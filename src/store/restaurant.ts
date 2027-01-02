import { create } from 'zustand';
import { Engine, newCode, newState, upgrade } from '../domain/engine';
import { parseAction } from '../domain/access';
import { isLate, lineView, type LineView } from '../domain/estimate';
import { readyLines } from '../domain/orders';
import type { Action, Notice, State } from '../domain/types';
import { onClaude, openDb, type Db, type Snap } from '../services/claude';
import { loadLocal, parseSaved, saveLocal, session, type Saved } from '../services/storage';
import { ring, say } from '../services/sound';

/**
 * Où vit le service :
 * - local    : tout se passe dans cet onglet ;
 * - server   : le serveur Node fait foi, cet onglet affiche et envoie des gestes ;
 * - host     : sur claude.ai, cet onglet fait foi et partage son état ;
 * - follower : sur claude.ai, cet onglet suit un autre appareil.
 */
export type Mode = 'local' | 'server' | 'host' | 'follower';
interface Toast extends Notice { id: number }
interface Store { state: State; canUndo: boolean; mode: Mode; link: 'ok' | 'lost'; askPin: '' | 'ask' | 'wrong'; canShare: boolean; toasts: Toast[]; sms: 'off' | 'test' | 'on'; ai: boolean; line: LineView | null;
  /** Le temps de trouver le serveur : un client ne doit jamais voir la salle ou la carte de démonstration à la place. */
  joining: boolean }

/** `#table-4` ouvre la page du client, seule, sans les écrans de l'équipe. */
export const guestTable = () => { const m = /^#table-(\d+)$/.exec(location.hash); return m ? Number(m[1]) : null; };
export const inLine = () => location.hash === '#file';
/** L'écran de la cuisine ne sonne que pour les commandes, et la salle ne sonne pas à chaque commande. */
const inKitchen = () => location.hash === '#cuisine';
/** Pages ouvertes par un client : ni sons, ni messages de l'équipe. */
const guest = () => guestTable() != null || inLine();
/** Jeton gardé sur ce téléphone, pour retrouver sa place après un rechargement. */
let code: string | null = null;
export function lineCode() { const K = 'suivi-tables/place'; if (!code) try { code = localStorage.getItem(K); } catch { /* mémoire seule */ } if (!code) { code = newCode(); try { localStorage.setItem(K, code); } catch { /* mémoire seule */ } } return code; }

const saved = loadLocal();
const engine = new Engine(restore(newState(saved?.layout), saved));
export const useRestaurant = create<Store>(() => ({ state: engine.state, canUndo: false, mode: 'local', link: 'ok', askPin: '', canShare: false, toasts: [], sms: 'off', ai: false, line: null, joining: guestTable() != null && !onClaude() }));
const set = useRestaurant.setState, mode = () => useRestaurant.getState().mode;
/** Lecture directe pour la scène 3D, à chaque image, sans passer par React. */
export const live = () => engine.state;

function restore(s: State, d: Saved | null): State { if (d?.settings) s.settings = { ...s.settings, ...d.settings }; if (d?.week) s.week = d.week; if (d?.menu) s.menu = d.menu; return s; }
function show() { set({ state: { ...engine.state }, canUndo: engine.canUndo, ...(inLine() && { line: lineView(engine.state, lineCode()) }) }); }
let tid = 0;
export function toast(text: string, level: Notice['level'] = 'info') {
  if (guest()) return;
  const t = { id: ++tid, text, level }; set((s) => ({ toasts: [...s.toasts.slice(-1), t] }));
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x !== t) })), 5000);
}
/** Un essai vidéo affiche ses propres alertes. Seules celles d'une démonstration se taisent, jamais celles d'un vrai service. */
let quiet = false;
export const hush = (v: boolean) => { quiet = v; };
engine.onNotice = (n) => { if (quiet && engine.state.demo) return; if (inKitchen() && n.to !== 'kitchen') return; toast(n.text, n.level); if (guest() || (n.to === 'kitchen' && !inKitchen())) return; if (engine.state.settings.sound) ring(n.level === 'alert'); say(n.text); };

/* ---------- Sauvegarde du restaurant ---------- */
let db: Db | null = null, dbReady = false, saveTimer: ReturnType<typeof setTimeout> | undefined, lastSaved = '';
function save() {
  if (mode() === 'server' || mode() === 'follower') return;
  const { layout, settings, week, menu } = engine.state, body = JSON.stringify({ layout, settings, week, menu });
  if (body === lastSaved) return; lastSaved = body;
  const d: Saved = { savedAt: Date.now(), layout, settings, week, menu }; saveLocal(d);
  clearTimeout(saveTimer); saveTimer = setTimeout(() => { if (db && dbReady) db.doc('plans/principal').set({ json: JSON.stringify(d) }).catch(() => toast("Le plan n'est gardé que sur cet appareil : la sauvegarde en ligne a échoué.")); }, 800);
}

/* ---------- Gestes ---------- */
const SAVED = new Set<Action['type']>(['layout', 'setting', 'week', 'undo', 'menuOpen', 'dishSave', 'dishRemove', 'dishMove', 'dishSoldOut']);
export function dispatch(a: Action) {
  if (mode() === 'server') { if (ws?.readyState === 1) ws.send(JSON.stringify({ action: a })); else toast('Connexion perdue. Réessayez dans un instant.', 'alert'); return; }
  if (mode() === 'follower') { db!.collection('actions').add({ json: JSON.stringify(a), rt: Date.now() }).catch(() => toast("L'action n'est pas partie. Réessayez.", 'alert')); return; }
  engine.dispatch(a); show(); publish();
  if (SAVED.has(a.type)) save();
}

/* ---------- Horloge ---------- */
let last = performance.now(), lastPublish = 0, lastHeard = 0;
function beat() {
  const n = performance.now(), dt = Math.min(60, (n - last) / 1000) * engine.state.speed; last = n;
  if (mode() === 'local' || mode() === 'host') {
    const sig = () => engine.state.log[0]?.at + engine.state.tables.map((t) => t.status + t.phase + !!t.call + t.heldFor + t.escalated).join() + engine.state.queue.length + engine.state.orders.map((o) => o.lines.map((l) => l.step)).join(), was = sig();
    engine.tick(dt); if (sig() !== was || (mode() === 'host' && Date.now() - lastPublish > 25000)) publish();
  } else { engine.state.now += dt; if (mode() === 'follower' && Date.now() - lastHeard > 90000) set({ link: 'lost' }); }
  if (mode() === 'server' && inLine()) { const l = useRestaurant.getState().line; if (l) set({ line: { ...l, now: l.now + dt } }); } else show();
}

/* ---------- Serveur Node ---------- */
let ws: WebSocket | null = null;
export async function joinServer(pin?: string) {
  const table = guestTable(); if (pin) session.set('pin', pin); const code = pin ?? session.get('pin');
  if (!guest() && !code) { set({ askPin: 'ask' }); return; }
  ws?.close(); const s = (ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`));
  s.onopen = () => s.send(JSON.stringify(inLine() ? { hello: 'line', code: lineCode() } : table != null ? { hello: 'guest', table } : { hello: 'staff', pin: code }));
  s.onmessage = (e) => {
    const m = JSON.parse(e.data) as { state?: State; line?: LineView; sms?: Store['sms']; canUndo?: boolean; notice?: Notice; refused?: boolean; smsTry?: boolean; ai?: boolean; answer?: AiReply; id?: number };
    if (m.refused) { session.set('pin', null); s.onclose = null; s.close(); set({ askPin: 'wrong' }); return; }
    if (m.smsTry != null) { tries.shift()?.(m.smsTry); return; }
    if (m.answer) { asks.get(m.id!)?.(m.answer); asks.delete(m.id!); return; }
    if (m.notice) engine.onNotice(m.notice);
    if (m.line) { set({ line: m.line, mode: 'server', link: 'ok', askPin: '' }); return; }
    if (m.state) { m.state.days ??= engine.state.days; m.state.menu ??= engine.state.menu; engine.state = m.state; set({ ai: !!m.ai, state: m.state, canUndo: !!m.canUndo, sms: m.sms ?? 'off', joining: false, mode: 'server', link: 'ok', askPin: '' }); }
  };
  s.onclose = () => { if (ws !== s) return; set({ link: 'lost' }); setTimeout(() => { if (ws === s) void joinServer(); }, 2000); };
}
const tries: ((ok: boolean) => void)[] = [];
/** Envoie un vrai SMS d'essai par le serveur. Faux si rien n'est parti. */
export function trySms(to: string, table: number): Promise<boolean> { if (mode() !== 'server' || ws?.readyState !== 1) return Promise.resolve(false); const s = ws; return new Promise((ok) => { tries.push(ok); s.addEventListener('close', () => ok(false), { once: true }); s.send(JSON.stringify({ trySms: { to, table } })); }); }
export type AiReply = { text: string } | { error: string };
const asks = new Map<number, (a: AiReply) => void>();
/** Pose la question à l'IA externe, si le patron l'a activée sur le serveur. */
export function askServer(q: string): Promise<AiReply> { const lost: AiReply = { error: 'Connexion perdue. Réessayez dans un instant.' }, s = ws; if (mode() !== 'server' || s?.readyState !== 1) return Promise.resolve(lost); return new Promise((ok) => { const id = ++tid; asks.set(id, ok); s.addEventListener('close', () => { asks.delete(id); ok(lost); }, { once: true }); s.send(JSON.stringify({ ask: { id, text: q } })); }); }
/** Rester sur une démonstration locale quand on n'a pas le code de l'équipe. */
export const stayLocal = () => set({ askPin: '' });

/* ---------- Partage sur claude.ai ---------- */
const HOST = 'host-id';
let hostId: string | null = null, stopActions: (() => void) | null = null, pending: ReturnType<typeof setTimeout> | undefined, writing = false, again = false, quit: string | null = null, known: Set<number> | null = null;
const seen = new Set<string>();
function publish() {
  if (mode() !== 'host' || pending) return;
  pending = setTimeout(async () => {
    pending = undefined; if (writing) { again = true; return; } writing = true; lastPublish = Date.now();
    try { await db!.doc('live/salle').set({ on: true, host: hostId, rt: Date.now(), json: JSON.stringify(engine.state) }); } catch (e) { const c = (e as { code?: string }).code; if (c !== 'unavailable' && c !== 'resource_exhausted' && mode() === 'host') { stopHost(); toast("Le direct s'est arrêté : cet appareil ne peut pas enregistrer.", 'alert'); } }
    writing = false; if (again) { again = false; publish(); }
  }, 500);
}
function startHost(id = Math.random().toString(36).slice(2)) {
  hostId = id; session.set(HOST, id); set({ mode: 'host' }); stopActions?.(); const t0 = Date.now();
  stopActions = db!.collection('actions').onSnapshot((s) => {
    if (mode() !== 'host' || s.metadata.fromCache) return;
    for (const d of s.docs) { if (seen.has(d.id)) continue; seen.add(d.id); const r = d.data(); let a: Action | null = null; try { a = parseAction(JSON.parse(String(r?.json))); } catch { /* ignorée */ } if (a && Number(r?.rt) > t0 - 60000) { engine.dispatch(a); if (SAVED.has(a.type)) save(); } db!.doc('actions/' + d.id).delete().catch(() => {}); }
    show(); publish();
  }, () => { stopHost(); toast("Le direct s'est arrêté.", 'alert'); });
  publish();
}
function stopHost() { set({ mode: 'local' }); session.set(HOST, null); stopActions?.(); stopActions = null; clearTimeout(pending); pending = undefined; }
function heard(s: Snap) {
  if (s.metadata.fromCache || !s.exists || mode() === 'host') return; const d = s.data()!;
  if (!d.on) { if (mode() === 'follower') { set({ mode: 'local' }); toast('Le poste principal a arrêté le direct.'); } return; }
  if (Date.now() - Number(d.rt) > 90000 || quit === d.host) return;
  let n: State; try { n = upgrade(JSON.parse(String(d.json))); } catch { return; }
  engine.state = n; if (d.host === session.get(HOST) && mode() === 'local') { startHost(String(d.host)); return; }
  n.now += Math.min(60, Math.max(0, (Date.now() - Number(d.rt)) / 1000)) * n.speed;
  const first = mode() === 'local'; lastHeard = Date.now(); set({ mode: 'follower', link: 'ok' }); show(); if (first) toast('Connecté à la salle en direct.');
  const urgent = new Set(n.tables.filter((t) => t.call || isLate(n, t) || readyLines(n, t.id).length).map((t) => t.id));
  if (known) for (const id of urgent) if (!known.has(id)) engine.onNotice({ text: `Table ${id} a besoin de vous`, level: 'alert' });
  known = urgent;
}
export function toggleShare() {
  if (mode() === 'local') { if (!db) return toast("La liaison entre appareils n'est pas disponible ici."); quit = null; startHost(); toast('Direct activé. Ouvrez cette page sur votre téléphone avec le même compte.'); }
  else if (mode() === 'host') { stopHost(); db?.doc('live/salle').set({ on: false }).catch(() => {}); }
  else if (mode() === 'follower') { db?.doc('live/salle').get().then((s) => { quit = String(s.data()?.host); }).catch(() => {}); set({ mode: 'local' }); }
}

/* ---------- Démarrage ---------- */
async function connect() {
  if (!onClaude()) { try { const r = await fetch('/api/health'); if (r.ok && (await r.json()).app === 'suivi-tables') { void joinServer(); return; } } catch { /* pas de serveur : démonstration locale */ } set({ joining: false }); return; }
  db = await openDb(); if (!db) return; set({ canShare: true });
  db.doc('live/salle').onSnapshot(heard, () => { db = null; set({ canShare: false }); });
  try {
    const s = await db.doc('plans/principal').get(), d = parseSaved(s.data()?.json as string), mine = loadLocal();
    if (d && d.savedAt > (mine?.savedAt ?? 0) && mode() === 'local') { engine.dispatch({ type: 'layout', layout: d.layout, empty: true }); restore(engine.state, d); saveLocal(d); show(); }
    dbReady = !s.metadata.fromCache;
  } catch { /* on garde la copie de l'appareil */ }
}
export function start() {
  const hot = window.claude?.hot, go = (d: unknown) => { const s = (d as { state?: State } | null)?.state; if (s?.tables && s.layout) engine.state = upgrade(s); show(); last = performance.now(); setInterval(beat, 250); void connect(); };
  hot?.snapshot?.(() => ({ state: engine.state })); if (hot?.ready) hot.ready(go); else go(hot?.data);
}
