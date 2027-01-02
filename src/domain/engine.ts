import { cleanLayout, TEMPLATES, type Layout } from './layout';
import { carry, demoDays, editDay, firstDay, newDay, newSeen, observe, serviceDate } from './journal';
import { cleanMenu, sampleMenu } from './menu';
import { applyOrder, isOrderAction, purgeOrders, readyLines, simulateOrders } from './orders';
import { band, isLate, mealSeconds } from './estimate';
import { OBJECTS, PHASES, SERVERS, type Action, type CallKind, type Notice, type Party, type State, type Table } from './types';

const MIN = 60, DAY = 86400;
const clamp = (v: unknown, a: number, b: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : a; };
const people = (n: number) => `${n} personne${n > 1 ? 's' : ''}`;
const NAMES = ['Yasmine', 'Paul', 'Nora', 'Hugo', 'Salma', 'Léa', 'Adam', 'Chloé', 'Rayan', 'Emma', 'Inès', 'Marc'];
const KINDS: CallKind[] = ['serveur', 'addition', 'eau', 'pain'];
const CALL_TEXT: Record<CallKind, string> = { serveur: 'appelle un serveur', addition: "demande l'addition", eau: "demande de l'eau", pain: 'demande du pain' };
/** Lectures identiques de suite exigées avant de croire la caméra. */
/** Une réservation entre dans la file 20 minutes avant l'heure, et sa table est gardée 15 minutes après. */
export const BOOKING = { before: 20 * MIN, after: 15 * MIN };
const HISTORY = { every: 2 * MIN, max: 300 };
/** Jeton impossible à deviner, pour relier un téléphone à sa place dans la file. */
export function newCode() { return [...crypto.getRandomValues(new Uint8Array(12))].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join(''); }
export const READS = { seat: 3, leave: 6, clean: 6, left: 3, decor: 24 };

/** f libre, a attend, r en retard, s servie, d à débarrasser. */
function cell(s: State, t: Table) { return t.status === 'free' ? 'f' : t.status === 'dirty' ? 'd' : t.visitedAt != null ? 's' : isLate(s, t) ? 'r' : 'a'; }
export const readyText = (q: Pick<Party, 'table' | 'booked'>) => `Votre table ${q.table} vous attend. Nous la gardons ${q.booked == null ? '10 minutes' : "jusqu'à 15 minutes après l'heure réservée"}.`;
export function newTable(id: number, seats: number): Table {
  return { id, seats, status: 'free', since: 0, guests: 0, visitedAt: null, lastVisitAt: -999, visits: 0, phase: 0, phaseAt: 0, call: null, claimedBy: null, heldFor: null, warned: false, escalated: false, manual: false, nextAt: null, check: false, mood: null, forgotten: null, unhappy: false };
}
export function newState(layout: Layout = TEMPLATES.bistrot, o: { demo?: boolean; now?: number } = {}): State {
  const now = o.now ?? 20 * 3600 + 14 * 60, demo = o.demo ?? true, day0 = firstDay(now), date = serviceDate({ now, day0 });
  return {
    now, demo, speed: 1, auto: demo, opening: demo, layout, tables: layout.tables.map((t) => newTable(t.id, t.seats)), queue: [], log: [], messages: [], seq: 1, nextArrival: now + 2,
    stats: { revenue: 0, covers: 0, late: 0, turns: 0, waits: [], moods: { good: 0, ok: 0, bad: 0 }, byTable: {} }, bookings: [], history: [],
    menu: demo ? sampleMenu() : { open: false, dishes: [], rev: 1 }, orders: [], orderNo: 0,
    settings: { delay: 5, escalate: 3, mealMinutes: [75, 95, 115], currency: '€', ticket: 28, sound: true, rush: 'normal', perServer: 20 },
    day0, today: newDay(date, demo), days: demo ? demoDays(date, layout) : [], seen: newSeen(),
    week: demo ? [[2150, 62], [2380, 62], [2640, 66], [3120, 70], [5480, 98], [6950, 112], [4380, 90]] : [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
  };
}

const TALLY = { n: 0, wait: 0, late: 0, stays: 0, time: 0, visits: 0 };
/** Complète un état enregistré par une version plus ancienne. */
export function upgrade(s: State): State {
  const d = newState(s.layout, { demo: s.demo, now: s.now });
  return { ...d, ...s, menu: cleanMenu(s.menu) ?? d.menu, stats: { ...d.stats, ...s.stats, byTable: Object.fromEntries(Object.entries(s.stats?.byTable ?? {}).map(([id, b]) => [id, { ...TALLY, ...b }])) }, settings: { ...d.settings, ...s.settings }, tables: s.tables.map((t) => ({ ...newTable(t.id, t.seats), ...t })), queue: s.queue.map((q) => ({ ...q, code: q.code ?? newCode(), coming: q.coming ?? false, sms: q.sms ?? 'none', booked: q.booked ?? null })) };
}

/** Règles du service. Ne connaît ni React ni le réseau : le navigateur et le serveur utilisent la même classe. */
export class Engine {
  private past: string[] = [];
  private reads = new Map<number, { key: string; n: number }>();
  /** Lectures avec un objet à une table que ses clients ont quittée, même si elle n'est pas encore notée à débarrasser. -1 : l'équipe s'en occupe déjà. */
  private bags = new Map<number, number>();
  /** Objets vus longtemps sur une table libre : ils font partie du décor. */
  private decor = new Map<number, Map<string, number>>();
  onNotice: (n: Notice) => void = () => {};
  /** Une table est gardée pour un groupe qui attendait : c'est le moment de le prévenir. */
  onReady: (q: Party) => void = () => {};
  constructor(public state: State, private rand: () => number = Math.random) {}

  get canUndo() { return this.past.length > 0; }
  private R(a: number, b: number) { return a + this.rand() * (b - a); }
  private table(id: unknown) { return this.state.tables.find((t) => t.id === Number(id)); }
  private log(text: string) { this.state.log.unshift({ at: this.state.now, text }); this.state.log.length = Math.min(this.state.log.length, 40); }
  private notify(text: string, level: Notice['level'] = 'info', to?: Notice['to']) { this.onNotice({ text, level, ...(to && { to }) }); }

  dispatch(a: Action) {
    /* « Annuler » concerne la salle : ni la carte, ni les gestes des clients et de la cuisine, sauf « Servi ». */
    if (!['undo', 'speed', 'auto', 'reset', 'detect', 'layout'].includes(a.type) && (!isOrderAction(a) || a.type === 'serve')) { this.past.push(JSON.stringify({ ...this.state, menu: undefined })); if (this.past.length > 20) this.past.shift(); }
    const was = this.state; this.apply(a); if (this.state !== was && a.type !== 'undo') carry(was, this.state, true);
    this.assignQueue(); observe(this.state);
  }

  private apply(a: Action) {
    const s = this.state, t = 'table' in a ? this.table(a.table) : undefined;
    if (isOrderAction(a)) {
      /* Apporter un plat, c'est aussi passer à la table. Une demande en cours reste à traiter. */
      const first = a.type === 'serve' && t?.visitedAt == null && readyLines(s, t?.id ?? 0).length > 0; applyOrder(s, a, (text, level, to) => this.notify(text, level, to));
      if (first) { const { call, unhappy } = t!; t!.call = null; this.apply({ type: 'visit', table: t!.id }); Object.assign(t!, { call, unhappy }); }
      return;
    }
    switch (a.type) {
      case 'seat':
        if (t?.status !== 'free') return;
        Object.assign(t, newTable(t.id, t.seats), { status: 'busy', since: s.now, phaseAt: s.now, guests: Math.round(clamp(a.guests, 1, t.seats)), manual: !a.auto });
        return this.log(`Table ${t.id} : ${people(t.guests)} ${t.guests > 1 ? 'installées' : 'installée'}`);
      case 'visit':
        if (t?.status !== 'busy') return;
        if (t.visitedAt == null) { t.visitedAt = s.now; s.stats.waits.push(s.now - t.since); const b = this.tally(t.id); b.n++; b.wait += s.now - t.since; if (s.stats.waits.length > 60) s.stats.waits.shift(); }
        if (t.call?.kind === 'addition') { t.phase = 4; t.phaseAt = s.now; }
        t.unhappy = false; t.nextAt = null; t.call = null; t.claimedBy = null; t.lastVisitAt = s.now; t.visits++;
        return this.log(`Table ${t.id} : un serveur est passé`);
      case 'claim': if (t && SERVERS.includes(a.by) && t.status !== 'free') t.claimedBy = t.claimedBy === a.by ? null : a.by; return;
      case 'phase': {
        if (t?.status !== 'busy') return;
        const p = Math.round(clamp(a.phase, 0, PHASES.length - 1));
        if (t.visitedAt == null) this.apply({ type: 'visit', table: t.id }); else if (p > t.phase) t.visits++;
        t.phase = p; t.phaseAt = s.now; t.nextAt = null; if (p === 4) t.call = null; return;
      }
      case 'call': {
        if (t?.status !== 'busy' || !KINDS.includes(a.kind)) return;
        t.call = { kind: a.kind, at: s.now, byGuest: !a.auto };
        if (a.kind === 'addition') { if (a.pay === 'carte' || a.pay === 'especes') t.call.pay = a.pay; if (a.split) t.call.split = Math.round(clamp(a.split, 1, 12)); }
        t.claimedBy = null; t.nextAt = null; return this.notify(`Table ${t.id} ${CALL_TEXT[a.kind]}`);
      }
      case 'uncall': if (t) { t.call = null; t.claimedBy = null; } return;
      case 'found': if (t?.forgotten) { this.log(`Table ${t.id} : ${t.forgotten}, mis de côté`); t.forgotten = null; this.bags.set(t.id, -1); } return;
      case 'checked': if (t) { t.check = false; this.reads.delete(t.id); } return;
      case 'leave': {
        if (t?.status !== 'busy') return;
        const stay = s.now - t.since, n = t.guests, i = band(n);
        if (stay > 20 * MIN) s.settings.mealMinutes[i] = Math.round(0.9 * s.settings.mealMinutes[i] + (0.1 * stay) / MIN);
        s.stats.revenue += n * s.settings.ticket; s.stats.covers += n; s.stats.turns++;
        { const b = this.tally(t.id); b.stays++; b.time += stay; b.visits += t.visits; }
        Object.assign(t, { status: 'dirty', since: s.now, call: null, claimedBy: null, nextAt: null, check: false, unhappy: false });
        return this.log(`Table ${t.id} : ${people(n)} ${n > 1 ? 'parties' : 'partie'}, à débarrasser`);
      }
      case 'feedback':
        if (t?.status !== 'busy' || t.mood || !['good', 'ok', 'bad'].includes(a.mood)) return;
        t.mood = a.mood; s.stats.moods[a.mood]++;
        if (a.mood === 'bad') { t.unhappy = true; t.claimedBy = null; this.log(`Table ${t.id} : client déçu`); this.notify(`Table ${t.id} : un client est déçu. Allez le voir avant qu'il parte.`, 'alert'); }
        return;
      case 'clean': if (t?.status === 'dirty') { Object.assign(t, newTable(t.id, t.seats)); this.log(`Table ${t.id} : propre et libre`); } return;
      case 'queueAdd': { const name = String(a.name ?? '').trim().slice(0, 24); const code = /^[a-z0-9]{12,40}$/.test(String(a.code)) ? a.code! : newCode(); if (name && s.queue.length < 30 && !s.queue.some((q) => q.code === code)) s.queue.push(this.party(name, a.size, code)); return; }
      case 'queueLeave': { const q = s.queue.find((q) => q.code === a.code); if (q) this.apply({ type: 'queueRemove', party: q.id }); return; }
      case 'coming': { const q = s.queue.find((q) => q.code === a.code); if (q?.status === 'notified' && !q.coming) { q.coming = true; this.notify(`${q.name} arrive pour la table ${q.table}`); } return; }
      case 'bookingAdd': { const name = String(a.name ?? '').trim().slice(0, 24); let at = Math.floor(s.now / DAY) * DAY + (clamp(a.at, 0, 1e9) % DAY); if (at < s.now - BOOKING.after) at += DAY; if (name && s.bookings.length < 100) { s.bookings.push({ id: s.seq++, name, size: Math.round(clamp(a.size, 1, 20)), at }); s.bookings.sort((x, y) => x.at - y.at); } return; }
      case 'bookingRemove': s.bookings = s.bookings.filter((b) => b.id !== a.booking); return;
      case 'queueSeat': { const q = s.queue.find((q) => q.id === a.party), u = q && this.table(q.table); if (!q || !u) return; u.heldFor = null; this.apply({ type: 'seat', table: u.id, guests: q.size, auto: a.auto }); s.queue = s.queue.filter((x) => x !== q); return; }
      case 'queueRemove': { const q = s.queue.find((q) => q.id === a.party), u = q && this.table(q.table); if (u && u.heldFor === q!.id) u.heldFor = null; s.queue = s.queue.filter((x) => x !== q); return; }
      case 'speed': if (s.demo) s.speed = [0, 1, 20, 60].includes(a.value) ? a.value : 1; return;
      case 'auto': if (s.demo) s.auto = !!a.value; return;
      case 'setting': return this.setting(a.key, a.value);
      case 'week': if (s.week[a.day]) s.week[a.day][a.field ? 1 : 0] = clamp(a.value, 0, 1e7); return;
      case 'day': return editDay(s, a);
      case 'layout': return this.setLayout(a.layout, !!a.empty);
      case 'detect': return this.detect(a.tables);
      case 'undo': { const u = this.past.pop(); if (u) {
        const { now, speed, menu, orders, orderNo } = s, old = JSON.parse(u) as State;
        /* Les commandes arrivées entre-temps restent. Seuls les plats marqués servis par le geste annulé redeviennent prêts. */
        for (const o of orders) o.lines.forEach((l, i) => { const w = old.orders.find((x) => x.id === o.id)?.lines[i]; if (l.step === 3 && w?.step === 2) { l.step = 2; l.at = w.at; } });
        this.state = Object.assign(old, { now, speed, menu, orders, orderNo });
      } return; }
      case 'reset': this.past = []; this.reads.clear(); { const { settings, week, demo, menu } = s; this.state = Object.assign(newState(s.layout, { demo, now: demo ? undefined : s.now }), { settings, week, menu, bookings: demo ? [] : s.bookings }); } return;
    }
  }

  private party(name: string, size: unknown, code = newCode(), booked: number | null = null): Party { return { id: this.state.seq++, name, size: Math.round(clamp(size, 1, 20)), at: this.state.now, status: 'waiting', table: null, notifiedAt: 0, seatAt: 0, code, coming: false, sms: 'none', booked }; }
  private tally(id: number) { return (this.state.stats.byTable[id] ??= { ...TALLY }); }
  /** Heure jusqu'à laquelle la table reste gardée. */
  static until(q: Party) { return Math.max(q.notifiedAt + 10 * MIN, q.booked == null ? 0 : q.booked + BOOKING.after); }

  private setting(key: string, v: unknown) {
    const c = this.state.settings;
    if (key === 'delay') c.delay = clamp(v, 1, 30); else if (key === 'escalate') c.escalate = clamp(v, 1, 30); else if (key === 'ticket') c.ticket = clamp(v, 1, 9999);
    else if (key === 'perServer') c.perServer = clamp(v, 4, 80);
    else if (key === 'sound') c.sound = !!v; else if (key === 'currency') c.currency = String(v).slice(0, 4);
    else if (key === 'rush' && (v === 'calme' || v === 'normal' || v === 'rush')) c.rush = v;
    else if (/^meal[012]$/.test(key)) c.mealMinutes[Number(key[4])] = clamp(v, 10, 300);
  }

  private setLayout(raw: unknown, empty: boolean) {
    const l = cleanLayout(raw), s = this.state; if (!l) return;
    this.past = []; s.layout = l; s.history = [];
    if (empty) { const { settings, week, bookings, menu } = s; this.state = Object.assign(newState(l, { demo: s.demo, now: s.now }), { settings, week, bookings, menu, speed: s.speed || 1, auto: s.auto }); return; }
    /* En plein service, une table gardée conserve ses clients si elle a encore assez de places. */
    s.tables = l.tables.map((t) => { const old = this.table(t.id); return old && old.guests <= t.seats ? Object.assign(old, { seats: t.seats }) : newTable(t.id, t.seats); });
  }

  /** Lectures de la caméra. Elles ne valident jamais le passage d'un serveur : seul le bouton le fait. */
  private detect(list: unknown) {
    if (!Array.isArray(list)) return;
    for (const r of list.slice(0, 100)) {
      const t = this.table(r?.id); if (!t) continue;
      if (clamp(r.confidence ?? 1, 0, 1) < 0.6) { if (!t.check) { t.check = true; this.log(`Table ${t.id} : détection incertaine, à vérifier`); } this.reads.delete(t.id); continue; }
      t.check = false;
      const guests = Math.round(clamp(r.guests, 0, 20)), plates = r.plates == null ? null : clamp(r.plates, 0, 50), left = this.leftBehind(t, guests, !guests && Array.isArray(r.left) ? OBJECTS.filter((o) => r.left.includes(o)) : []), key = guests > 0 ? 'in' : plates === 0 && !left.length && !t.forgotten && t.status !== 'busy' ? 'clean' : 'out'; // un verre vu une fois sur deux ne doit pas retarder un départ
      const last = this.reads.get(t.id), n = last?.key === key ? last.n + 1 : 1; this.reads.set(t.id, { key, n });
      if (t.status === 'free' && guests > 0 && n >= READS.seat) {
        /* Le groupe attendu s'assoit à sa table : il quitte la file. */
        const q = this.state.queue.find((q) => q.id === t.heldFor); this.apply({ type: 'seat', table: t.id, guests }); if (q) { this.state.queue = this.state.queue.filter((x) => x !== q); this.log(`${q.name} : à table ${t.id}`); }
      }
      else if (t.status === 'busy' && guests === 0 && n >= READS.leave) { this.apply({ type: 'leave', table: t.id }); this.reads.delete(t.id); }
      else if (t.status === 'dirty' && key === 'clean' && n >= READS.clean) this.apply({ type: 'clean', table: t.id });
    }
  }

  /** Un objet n'est oublié que sur une table à débarrasser : sur une table libre, quelqu'un est peut-être en train de s'installer. */
  private leftBehind(t: Table, guests: number, seen: string[]): string[] {
    const known = this.decor.get(t.id) ?? new Map<string, number>(); this.decor.set(t.id, known); if (t.status === 'free') for (const o of seen) known.set(o, (known.get(o) ?? 0) + 1);
    const left = seen.filter((o) => (known.get(o) ?? 0) < READS.decor), n = this.bags.get(t.id) ?? 0;
    if (t.status === 'free' || guests) this.bags.delete(t.id);
    else if (n < 0) return left; /* l'équipe s'en occupe déjà */
    else if (left.length) {
      this.bags.set(t.id, Math.min(READS.leave, n + 1));
      if (t.status === 'dirty' && n + 1 >= READS.left && !t.forgotten) { t.forgotten = left.join(' et '); this.log(`Table ${t.id} : objet oublié, ${t.forgotten}`); this.notify(`Table ${t.id} : objet oublié (${t.forgotten}). Les clients viennent de partir.`, 'alert'); }
    } else if (n > 1) this.bags.set(t.id, n - (t.forgotten ? 0.25 : 0.5)); /* le modèle perd souvent un petit objet : une alerte ne s'efface qu'après une vingtaine de lectures sans lui */
    else { this.bags.delete(t.id); if (t.forgotten) { this.log(`Table ${t.id} : ${t.forgotten}, repris`); t.forgotten = null; } }
    return left;
  }

  /** Propose une table propre au premier groupe qui y tient, et la garde 10 minutes. */
  private assignQueue() {
    const s = this.state;
    for (const q of s.queue) {
      const t = q.table == null ? undefined : this.table(q.table);
      if (q.status === 'notified' && t?.heldFor !== q.id) { q.status = 'waiting'; q.table = null; }
      else if (q.status === 'notified' && s.now > Engine.until(q)) { t!.heldFor = null; q.status = 'absent'; q.table = null; }
    }
    s.queue = s.queue.filter((q) => q.status !== 'absent' || s.now < Engine.until(q) + 10 * MIN);
    for (const q of s.queue) {
      if (q.status !== 'waiting') continue;
      /* La caméra voit déjà quelqu'un s'asseoir : cette table n'est plus à proposer. */
      const t = s.tables.filter((t) => t.status === 'free' && !t.heldFor && t.seats >= q.size && this.reads.get(t.id)?.key !== 'in').sort((a, b) => a.seats - b.seats)[0];
      if (!t) continue;
      /* Table libre dès l'arrivée : le groupe est encore à l'accueil, inutile de lui écrire. */
      const direct = q.booked == null && s.now - q.at < (q.sms === 'planned' ? 3 : 20); if (direct) q.sms = 'none';
      t.heldFor = q.id; Object.assign(q, { status: 'notified', table: t.id, notifiedAt: s.now, seatAt: q.booked != null ? Math.max(s.now + 30, q.booked + this.R(-180, 300)) : s.now + (direct ? this.R(7, 14) : this.R(40, 90)) });
      if (!direct) { s.messages.unshift({ at: s.now, to: q.name, text: readyText(q) }); this.onReady(q); s.messages.length = Math.min(s.messages.length, 12); this.notify(`Message prêt pour ${q.name} : table ${t.id}`); }
    }
  }

  /** Avance l'horloge, par pas de 10 secondes au plus. */
  tick(seconds: number) { let r = seconds; while (r > 0) { const d = Math.min(10, r); this.step(d); r -= d; } }

  private step(dt: number) {
    const s = this.state; s.now += dt;
    while (s.bookings[0] && s.now >= s.bookings[0].at - BOOKING.before) { const b = s.bookings.shift()!; s.queue.unshift(this.party(b.name, b.size, newCode(), b.at)); this.log(`Réservation de ${b.name} : table à préparer`); }
    if (s.now - (s.history.at(-1)?.at ?? -1e9) >= HISTORY.every) { s.history.push({ at: s.now, cells: s.tables.map((t) => cell(s, t)).join('') }); if (s.history.length > HISTORY.max) s.history.shift(); }
    for (const t of s.tables) {
      if (isLate(s, t)) {
        if (!t.warned) { t.warned = true; s.stats.late++; this.tally(t.id).late++; this.log(`Table ${t.id} : délai dépassé, équipe prévenue`); this.notify(`Table ${t.id} attend depuis ${s.settings.delay} min. Toute l'équipe est prévenue.`, 'alert'); }
        if (!t.escalated && !t.claimedBy && s.now - t.since >= (s.settings.delay + s.settings.escalate) * MIN) { t.escalated = true; this.log(`Table ${t.id} : toujours personne, responsable prévenu`); this.notify(`Table ${t.id} : toujours personne. Le responsable est prévenu.`, 'alert'); }
      }
      if (s.demo && s.auto && !t.manual) this.simulate(t, dt);
    }
    if (s.demo && s.auto) { this.arrivals(); simulateOrders(s, (text, level, to) => this.notify(text, level, to)); }
    purgeOrders(s);
    this.assignQueue(); observe(s);
  }

  private simulate(t: Table, dt: number) {
    const s = this.state, due = (at: () => number) => { t.nextAt ??= at(); if (s.now < t.nextAt) return false; t.nextAt = null; return true; };
    if (t.status === 'dirty') { if (due(() => s.now + this.R(90, 260))) this.apply({ type: 'clean', table: t.id }); return; }
    if (t.status !== 'busy') return;
    if (t.unhappy) { if (due(() => s.now + this.R(60, 180))) this.apply({ type: 'visit', table: t.id }); return; }
    if (t.call) { if (!t.call.byGuest && due(() => s.now + this.R(50, 200))) this.apply({ type: 'visit', table: t.id }); return; }
    if (t.visitedAt == null) { if (due(() => Math.max(s.now + 20, t.since + (this.rand() < 0.2 ? this.R(6, 8) : this.R(1, 4)) * MIN))) this.apply({ type: 'visit', table: t.id }); return; }
    const part = [0.1, 0.3, 0.35, 0.2][t.phase];
    if (due(() => Math.max(s.now + this.R(30, 240), t.phaseAt + (t.phase > 3 ? this.R(6, 9) * MIN : mealSeconds(s, t.guests) * part * this.R(0.8, 1.25))))) {
      if (t.phase > 3) { if (!t.mood && this.rand() < 0.5) { const bad = t.warned && this.rand() < 0.6; this.apply({ type: 'feedback', table: t.id, mood: bad ? 'bad' : this.rand() < 0.75 ? 'good' : 'ok' }); if (bad) return; } this.apply({ type: 'leave', table: t.id }); }
      else if (t.phase === 3) this.apply({ type: 'call', table: t.id, kind: 'addition', pay: this.rand() < 0.8 ? 'carte' : 'especes', auto: true });
      else { t.phase++; t.phaseAt = s.now; t.lastVisitAt = s.now; t.visits++; }
    } else if (t.phase < 3 && this.rand() < dt / (60 * MIN)) this.apply({ type: 'call', table: t.id, kind: KINDS[[0, 2, 3][Math.floor(this.rand() * 3)]], auto: true });
  }

  private arrivals() {
    const s = this.state, max = Math.max(0, ...s.tables.map((t) => t.seats));
    if (s.opening && s.tables.filter((t) => t.status !== 'free' || t.heldFor).length >= s.tables.length * 0.65) s.opening = false;
    if (max && s.now >= s.nextArrival) {
      const every = { calme: 9, normal: 5, rush: 1.5 }[s.settings.rush];
      s.nextArrival = s.now + (s.opening ? this.R(7, 16) : this.R(0.5, 1.5) * every * MIN);
      if (s.queue.length < 5) this.apply({ type: 'queueAdd', name: NAMES[s.seq % NAMES.length], size: Math.min(max, [2, 2, 3, 4, 2, 5, 4, 6][Math.floor(this.rand() * 8)]) });
    }
    for (const q of [...s.queue]) if (q.status === 'notified' && s.now >= q.seatAt) this.apply({ type: 'queueSeat', party: q.id, auto: true });
  }
}
