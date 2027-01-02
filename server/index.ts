/* Serveur du service en salle. Il fait tourner le même moteur que le navigateur et fait foi pour tous les appareils. */
import { createServer, type IncomingMessage } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { networkInterfaces } from 'node:os';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import { Fusion } from '../src/domain/fusion';
import { Engine, newCode, newState, readyText, upgrade } from '../src/domain/engine';
import { lineView } from '../src/domain/estimate';
import { toE164 } from '../src/domain/phone';
import { aiLabel, aiOn, askAi } from './ai';
import { carry } from '../src/domain/journal';
import { sendSms, smsLabel, smsMode } from './sms';
import { guestMay, guestView, lineMay, parseAction } from '../src/domain/access';
import { isOrderAction } from '../src/domain/orders';
import { cleanLayout } from '../src/domain/layout';
import type { State } from '../src/domain/types';

const env = process.env, PORT = Number(env.PORT ?? 8787), DEMO = env.DEMO === '1', DIST = resolve('dist'), FILE = resolve(env.DATA_FILE ?? (DEMO ? 'data/demo.json' : 'data/service.json'));
const PIN = env.STAFF_PIN || String(randomInt(100000, 999999)), TOKEN = env.CAMERA_TOKEN || randomBytes(16).toString('hex');
const same = (a: unknown, b: string) => { const x = Buffer.from(String(a ?? '')), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const clock = () => { const d = new Date(); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); };

function load(): State {
  const fresh = (l?: State['layout']) => newState(l, { demo: DEMO, now: DEMO ? undefined : clock() });
  try { const s = JSON.parse(readFileSync(FILE, 'utf8')) as State & { savedAt: number }, l = cleanLayout(s.layout); if (!l) return fresh();
    /* On reprend le service après un redémarrage court ; au-delà, on garde le restaurant, ses réglages et les réservations à venir. */
    if (Date.now() - s.savedAt < 6 * 3600e3) { s.now += DEMO ? 0 : (Date.now() - s.savedAt) / 1000; return upgrade(s); }
    const n = Object.assign(fresh(l), { settings: s.settings, week: s.week, menu: s.menu }), shift = n.now - s.now - (Date.now() - s.savedAt) / 1000;
    if (!DEMO) n.bookings = (s.bookings ?? []).map((b) => ({ ...b, at: Math.round(b.at + shift) })).filter((b) => b.at > n.now - 900);
    return carry(s, upgrade(n)); } catch { return fresh(); }
}
const engine = new Engine(load());
let dirty = true;
function save() { if (!dirty) return; dirty = false; mkdirSync(resolve(FILE, '..'), { recursive: true }); writeFileSync(FILE + '.tmp', JSON.stringify({ ...engine.state, savedAt: Date.now() })); renameSync(FILE + '.tmp', FILE); }

/* Téléphones saisis à l'accueil, par jeton de groupe. Effacés dès que le groupe quitte la file, et perdus à l'arrêt. */
const phones = new Map<string, string>();
const forget = () => { for (const code of phones.keys()) if (!engine.state.queue.some((q) => q.code === code && q.status !== 'absent')) phones.delete(code); };
engine.onReady = (q) => {
  const to = phones.get(q.code); if (!to) { if (q.sms !== 'none') q.sms = 'failed'; return; }
  phones.delete(q.code); const text = `${engine.state.layout.name} : ${engine.state.messages[0].text}`;
  void sendSms(to, text).then((ok) => { const p = engine.state.queue.find((x) => x.code === q.code); if (p) p.sms = ok ? 'sent' : 'failed'; if (!ok) engine.onNotice({ text: `SMS non envoyé à ${q.name} : prévenez ce groupe de vive voix.`, level: 'alert' }); broadcast(); });
};

/* L'historique pèse lourd et change une fois par jour : chaque appareil ne le reçoit que s'il a changé. */
const sentDays = new WeakMap<WebSocket, State['days']>();
function staffState(w: WebSocket) { const { days, ...rest } = engine.state; if (sentDays.get(w) === days) return rest; sentDays.set(w, days); return engine.state; }
type Client = { role: 'staff' } | { role: 'guest'; table: number } | { role: 'line'; code: string };
const clients = new Map<WebSocket, Client>();
/* La carte peut être longue : elle n'est renvoyée que si elle a changé. */
const menus = new WeakMap<WebSocket, number>();
function light<T extends Pick<State, 'menu'>>(w: WebSocket, s: T) { if (menus.get(w) === s.menu.rev) return { ...s, menu: undefined }; menus.set(w, s.menu.rev); return s; }
function sendTo(w: WebSocket, c: Client) { if (w.readyState === 1) w.send(JSON.stringify(c.role === 'staff' ? { state: light(w, staffState(w)), canUndo: engine.canUndo, sms: smsMode, ai: aiOn } : c.role === 'line' ? { line: lineView(engine.state, c.code) } : { state: light(w, guestView(engine.state, c.table)) })); }
const broadcast = () => { forget(); dirty = true; for (const [w, c] of clients) sendTo(w, c); };
engine.onNotice = (notice) => { for (const [w, c] of clients) if (c.role === 'staff' && w.readyState === 1) w.send(JSON.stringify({ notice })); };

/* Plusieurs caméras peuvent suivre la même salle. Une caméra qui se tait est signalée, sinon ses tables restent figées sans que personne le sache. */
const fusion = new Fusion();
setInterval(() => { for (const c of fusion.silent(Date.now())) engine.onNotice({ text: `${c.name} ne répond plus. Surveillez vous-même ${c.tables.length > 1 ? 'les tables' : 'la table'} ${c.tables.join(', ')}.`, level: 'alert' }); }, 5000).unref();

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css', '.svg': 'image/svg+xml' };
async function body(q: IncomingMessage) { let s = ''; for await (const c of q) { s += c; if (s.length > 1e5) throw new Error('trop long'); } return JSON.parse(s); }
const http = createServer(async (q, r) => {
  const url = new URL(q.url ?? '/', 'http://x'), json = (code: number, v: object) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(v)); };
  if (url.pathname === '/api/health') return json(200, { app: 'suivi-tables', demo: DEMO });
  if (url.pathname === '/api/detections' && q.method === 'POST') {
    if (!same(q.headers.authorization, 'Bearer ' + TOKEN)) return json(401, { error: 'jeton caméra refusé' });
    try { const b = await body(q); if (!Array.isArray(b?.tables)) return json(400, { error: 'attendu : { "tables": [{ "id", "guests", "plates", "confidence" }] }' }); const fused = fusion.push(b.camera, b.tables, Date.now()); if (fused.length) { engine.dispatch({ type: 'detect', tables: fused }); broadcast(); } return json(200, { ok: true }); } catch { return json(400, { error: 'JSON illisible' }); }
  }
  /* Ce dont la page caméra a besoin, et rien d'autre : ni noms, ni file d'attente. */
  if (url.pathname === '/api/tables' && q.method === 'GET') {
    if (!same(q.headers.authorization, 'Bearer ' + TOKEN)) return json(401, { error: 'jeton caméra refusé' });
    const { tables, queue } = engine.state; return json(200, { cameras: fusion.list(Date.now()), tables: tables.map((t) => ({ id: t.id, seats: t.seats, status: t.status, guests: t.guests, held: queue.find((p) => p.id === t.heldFor)?.size ?? null, check: t.check })) });
  }
  if (url.pathname.startsWith('/api/')) return json(404, { error: 'inconnu' });
  let f: string; try { f = normalize(join(DIST, decodeURIComponent(url.pathname))); } catch { return json(400, { error: 'adresse illisible' }); }
  if (f !== DIST && !f.startsWith(DIST + sep)) return json(403, { error: 'interdit' });
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(DIST, 'index.html');
  if (!existsSync(f)) return json(503, { error: "Lancez d'abord : npm run build" });
  /* Les pages sont isolées des autres sites : le navigateur permet alors à l'analyse vidéo d'utiliser plusieurs cœurs. */
  const isolated = f.endsWith('.html') ? { 'cross-origin-opener-policy': 'same-origin' } : {}, strict = f.endsWith('.html') || /\.m?js$/.test(f) ? { 'cross-origin-embedder-policy': f === join(DIST, 'camera.html') ? 'require-corp' : 'credentialless' } : {};
  r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', ...isolated, ...strict }); createReadStream(f).pipe(r);
});

const joins = new Map<string, number[]>();
const fails = new Map<string, { n: number; at: number }>();
new WebSocketServer({ server: http, path: '/ws', maxPayload: 1e5 }).on('connection', (w, q) => {
  const ip = q.socket.remoteAddress ?? '';
  w.on('error', () => w.close());
  w.on('close', () => clients.delete(w));
  w.on('message', (raw) => {
    let m: { hello?: string; pin?: string; table?: number; code?: string; action?: unknown; trySms?: { to?: unknown; table?: unknown }; ask?: { id: number; text: unknown } }; try { m = JSON.parse(String(raw)); } catch { return; }
    const c = clients.get(w);
    if (!c) {
      let n: Client;
      if (m.hello === 'guest') n = { role: 'guest', table: Number(m.table) };
      else if (m.hello === 'line') { if (!/^[a-z0-9]{12,40}$/.test(String(m.code))) return; n = { role: 'line', code: m.code! }; }
      else { const f = fails.get(ip), blocked = f && f.n >= 8 && Date.now() - f.at < 60000; if (blocked || !same(m.pin, PIN)) { fails.set(ip, { n: blocked ? f.n : (f && Date.now() - f.at < 60000 ? f.n : 0) + 1, at: blocked ? f.at : Date.now() }); w.send(JSON.stringify({ refused: true })); return; } fails.delete(ip); n = { role: 'staff' }; }
      clients.set(w, n); return sendTo(w, n);
    }
    /* Essai vidéo : un vrai SMS, vers le numéro que l'équipe vient de saisir. Rien n'est gardé. */
    if (m.trySms && c.role === 'staff') {
      const to = toE164(m.trySms.to), table = Math.round(Number(m.trySms.table)), reply = (ok: boolean) => { if (w.readyState === 1) w.send(JSON.stringify({ smsTry: ok })); };
      if (!to || !(table >= 1 && table <= 999)) return reply(false); return void sendSms(to, `${engine.state.layout.name} (essai) : ${readyText({ table, booked: null })}`).then(reply);
    }
    if (typeof m.ask?.text === 'string' && c.role === 'staff') { const { id, text } = m.ask as { id: number; text: string }; return void askAi(engine.state, text).then((answer) => { if (w.readyState === 1) w.send(JSON.stringify({ answer, id })); }); }
    const a = parseAction(m.action); if (!a || (c.role === 'guest' && !guestMay(a, c.table)) || (c.role === 'line' && !lineMay(a, c.code))) return;
    if (a.type === 'queueAdd') {
      if (c.role === 'line') { const t = (joins.get(ip) ?? []).filter((x) => Date.now() - x < 600000); if (t.length >= 10) return; joins.set(ip, [...t, Date.now()]); }
      else { a.code = newCode(); const to = smsMode === 'off' ? null : toE164((m.action as { phone?: unknown }).phone); if (to) phones.set(a.code, to); engine.dispatch(a); const q = engine.state.queue.find((x) => x.code === a.code); if (q?.status === 'waiting' && to) q.sms = 'planned'; return broadcast(); }
    }
    engine.dispatch(a); broadcast(); if (isOrderAction(a)) save();
  });
});

let last = performance.now();
setInterval(() => { const n = performance.now(); engine.tick(((n - last) / 1000) * engine.state.speed); last = n; }, 250);
setInterval(broadcast, 1000); setInterval(save, 10000);
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { dirty = true; save(); process.exit(0); });
http.listen(PORT, () => {
  const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
  console.log(`\nSuivi des tables${DEMO ? ' (démonstration)' : ''}`);
  for (const h of ['localhost', ...ips]) console.log(`  http://${h}:${DEMO ? 5173 : PORT}`);
  console.log(`  Code de l'équipe : ${PIN}\n  Jeton de la caméra : ${TOKEN} (page http://localhost:${DEMO ? 5173 : PORT}/camera.html)\n  SMS : ${smsLabel}\n  IA externe : ${aiLabel}\n`);
});
