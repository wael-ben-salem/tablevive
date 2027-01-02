/* Historique du service, jour par jour. Il observe l'état après chaque pas, sans intervenir dans les règles.
   Aucun nom, ni de client ni de serveur : uniquement des totaux par jour, par heure et par table. */
import type { Layout } from './layout';
import type { State } from './types';

const HOUR = 3600, DAY = 86400, KEEP = 120;
/** Un service qui finit après minuit appartient à la veille, jusqu'à 5 h. */
const CUT = 5 * HOUR;

/** Une heure de service : clients installés, clients présents au plus fort, alertes, premiers passages, somme de leurs attentes (secondes). */
export type HourLog = [arrived: number, present: number, late: number, visits: number, wait: number];
export interface DayLog {
  date: string; sim: boolean;
  groups: number; covers: number; revenue: number; late: number;
  visits: number; wait: number; stays: number; stay: number;
  /** Groupes de la file installés (et leur attente), puis groupes partis sans table. Sans les réservations. */
  queued: number; queueWait: number; gone: number;
  moods: [good: number, ok: number, bad: number];
  hours: Record<number, HourLog>;
  tables: Record<number, [visits: number, wait: number, late: number]>;
  /** Saisis par le patron : serveurs en salle au plus fort, et jour à écarter des comparaisons. */
  servers: number | null; skip: boolean;
}
/** Ce qui a déjà été compté. Gardé dans l'état : une annulation reste exacte. */
export interface Seen { revenue: number; late: number; moods: [number, number, number]; tables: DayLog['tables']; seats: Record<number, number>; queue: Record<number, [at: number, table: number | null, booked: boolean]> }

/* ---------- Dates : 'AAAA-MM-JJ', sans fuseau ---------- */
const pad = (n: number) => String(n).padStart(2, '0');
export const utc = (date: string) => new Date(date + 'T00:00:00Z');
export const addDays = (date: string, n: number) => new Date(utc(date).getTime() + n * DAY * 1000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / DAY / 1000);
/** 0 pour lundi, 6 pour dimanche, comme `week`. */
export const weekday = (date: string) => (utc(date).getUTCDay() + 6) % 7;
export const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Date du minuit d'où part l'horloge du service. */
export const firstDay = (now: number, today = localDate()) => addDays(today, -Math.floor(now / DAY));
export const serviceDate = (s: Pick<State, 'now' | 'day0'>, at = s.now) => addDays(s.day0, Math.floor((at - CUT) / DAY));

export const newDay = (date: string, sim: boolean): DayLog => ({ date, sim, groups: 0, covers: 0, revenue: 0, late: 0, visits: 0, wait: 0, stays: 0, stay: 0, queued: 0, queueWait: 0, gone: 0, moods: [0, 0, 0], hours: {}, tables: {}, servers: null, skip: false });
export const newSeen = (): Seen => ({ revenue: 0, late: 0, moods: [0, 0, 0], tables: {}, seats: {}, queue: {} });
const hourOf = (d: DayLog, at: number): HourLog => (d.hours[Math.floor(at / HOUR) % 24] ??= [0, 0, 0, 0, 0]);
const close = (days: DayLog[], d: DayLog) => [...days.filter((x) => x.date !== d.date), d].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-KEEP);

/** À appeler après chaque geste et chaque pas d'horloge. */
export function observe(s: State) {
  const date = serviceDate(s);
  if (s.today.date !== date) { if (s.today.groups) s.days = close(s.days, s.today); s.today = newDay(date, s.demo); }
  const d = s.today, was = s.seen, st = s.stats, now: HourLog = [0, 0, 0, 0, 0], fresh = new Set<number>();
  const more = (a: number, b: number) => Math.max(0, a - b);

  let present = 0;
  for (const t of s.tables) {
    const since = was.seats[t.id];
    if (since != null && (t.status !== 'busy' || t.since !== since)) { const end = t.status === 'dirty' ? t.since : s.now; if (end > since) { d.stays++; d.stay += Math.round(end - since); } delete was.seats[t.id]; }
    if (t.status !== 'busy') continue;
    present += t.guests;
    if (was.seats[t.id] == null) { was.seats[t.id] = t.since; fresh.add(t.id); d.groups++; d.covers += t.guests; hourOf(d, t.since)[0] += t.guests; }
  }
  now[1] = present;

  for (const [id, b] of Object.entries(st.byTable)) {
    const o = was.tables[+id] ?? [0, 0, 0], n = more(b.n, o[0]), wait = more(b.wait, o[1]), late = more(b.late, o[2]);
    if (n || late) { const x = (d.tables[+id] ??= [0, 0, 0]); x[0] += n; x[1] += Math.round(wait); x[2] += late; d.visits += n; d.wait += Math.round(wait); now[3] += n; now[4] += Math.round(wait); }
    was.tables[+id] = [b.n, b.wait, b.late];
  }
  const late = more(st.late, was.late); d.late += late; now[2] += late; was.late = st.late;
  /* Une heure sans personne n'est pas créée : elle fausserait les heures d'ouverture. */
  if (now.some(Boolean)) { const h = hourOf(d, s.now); h[1] = Math.max(h[1], now[1]); h[2] += now[2]; h[3] += now[3]; h[4] += now[4]; }
  d.revenue += more(st.revenue, was.revenue); was.revenue = st.revenue;
  (['good', 'ok', 'bad'] as const).forEach((k, i) => { d.moods[i] += more(st.moods[k], was.moods[i]); was.moods[i] = st.moods[k]; });

  for (const [id, [at, table, booked]] of Object.entries(was.queue)) {
    if (s.queue.some((q) => q.id === +id)) continue;
    delete was.queue[+id]; if (booked) continue;
    if (table != null && fresh.has(table)) { d.queued++; d.queueWait += Math.round(s.now - at); } else d.gone++;
  }
  for (const q of s.queue) was.queue[q.id] = [q.at, q.table, q.booked != null];
}

/** Un nouveau service, ou un redémarrage, ne doit pas effacer l'historique. La démonstration, elle, repart de zéro. */
export function carry(from: State, to: State, sameClock = false) { if (!to.demo) { to.days = from.days ?? []; to.today = from.today ?? to.today; if (sameClock) to.day0 = from.day0; } return to; }

export function editDay(s: State, a: { date: string; servers?: number | null; skip?: boolean }) {
  const edit = (d: DayLog): DayLog => (d.date !== a.date ? d : { ...d, ...(a.servers !== undefined && { servers: Number(a.servers) >= 1 ? Math.min(99, Math.round(Number(a.servers))) : null }), ...(a.skip !== undefined && { skip: !!a.skip }) });
  s.today = edit(s.today); s.days = s.days.map(edit);
}

/* ---------- Démonstration : six semaines inventées, toujours les mêmes pour une date donnée ---------- */
const TYPICAL = [77, 85, 94, 111, 196, 248, 156];
const SHAPE: [hour: number, part: number][] = [[12, 0.16], [13, 0.17], [14, 0.05], [19, 0.14], [20, 0.25], [21, 0.17], [22, 0.06]];
export function demoDays(today: string, layout: Layout, ticket = 28, weeks = 6): DayLog[] {
  const seats = layout.tables.reduce((a, t) => a + t.seats, 0); if (!seats) return [];
  const out: DayLog[] = [], lastSaturday = addDays(today, -(((weekday(today) + 1) % 7) + 1));
  for (let i = weeks * 7; i >= 1; i--) {
    const date = addDays(today, -i); let seed = Math.floor(utc(date).getTime() / 864e5) * 7919 + 13;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647, R = (a: number, b: number) => a + rand() * (b - a); for (let k = 0; k < 5; k++) rand();
    /* Le dernier samedi se passe mal, pour que la question « Pourquoi samedi était lent ? » ait une réponse à montrer. */
    const rough = date === lastSaturday, d = newDay(date, true), target = Math.round(TYPICAL[weekday(date)] * (rough ? 1.14 : R(0.88, 1.1)));
    const shape = SHAPE.map(([h, p]) => [h, p * (rough && h === 20 ? 1.45 : R(0.88, 1.12))] as const), sum = shape.reduce((a, [, p]) => a + p, 0);
    for (const [h, p] of shape) {
      const arrived = Math.round((target * p) / sum), groups = Math.max(1, Math.round(arrived / 2.7)), before = d.hours[h - 1]?.[0] ?? 0, present = Math.min(seats, Math.round(arrived + before * 0.5));
      const slow = (present / seats) * (rough && h >= 19 ? 1.9 : 1), each = 110 + 120 * slow * R(0.85, 1.15), late = Math.min(groups, Math.round(groups * Math.max(0, slow - 0.45) * 0.22));
      d.hours[h] = [arrived, present, late, groups, Math.round(each * groups)];
      d.covers += arrived; d.groups += groups; d.visits += groups; d.wait += d.hours[h][4]; d.late += late;
    }
    /* Répartition entre les tables : deux d'entre elles sont loin du bar et attendent plus. */
    const w = layout.tables.map((_, k) => (k % 6 === 4 ? (rough ? 1.9 : 1.35) : 1) * R(0.85, 1.15)), n = layout.tables.map((_, k) => Math.floor(d.visits / w.length) + (k < d.visits % w.length ? 1 : 0)), all = w.reduce((a, x, k) => a + x * n[k], 0);
    layout.tables.forEach((t, k) => { if (n[k]) d.tables[t.id] = [n[k], Math.round((d.wait * w[k] * n[k]) / all), 0]; });
    const order = layout.tables.map((_, k) => k).filter((k) => n[k]).sort((a, b) => w[b] - w[a]); for (let k = 0; k < d.late; k++) d.tables[layout.tables[order[Math.floor(rand() ** 2 * order.length)]].id][2]++;
    d.wait = Object.values(d.tables).reduce((a, x) => a + x[1], 0);
    d.revenue = d.covers * ticket; d.stays = d.groups; d.stay = Math.round(d.groups * (rough ? 98 : R(82, 90)) * 60);
    d.queued = Math.round(d.groups * 0.12); d.queueWait = Math.round(d.queued * (rough ? 1260 : R(480, 840))); d.gone = Math.round(d.queued * (rough ? 0.5 : R(0, 0.18)));
    const votes = Math.round(d.groups * 0.4), bad = Math.round(votes * (rough ? 0.2 : R(0.02, 0.08))), ok = Math.round(votes * 0.2); d.moods = [votes - bad - ok, ok, bad];
    d.servers = Math.max(1, Math.ceil(Math.max(...Object.values(d.hours).map((x) => x[1])) / 20) - (rough ? 1 : 0)); out.push(d);
  }
  return out;
}
