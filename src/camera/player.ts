/* Lit une vidéo en l'analysant. L'analyse passe devant l'image affichée : les cadres tombent juste, même sur un ordinateur lent.
   Au premier passage, la lecture ralentit si besoin. Ensuite tout est en mémoire. Rien ne quitte l'onglet. */
import type { Ask } from './outline';
import { isLate } from '../domain/estimate';
import type { TableStatus } from '../domain/types';
import { mmss, tableLabel, urgent } from '../ui/format';
import { Finder, nearest, type Pt } from './room';
import { measure, type TableReport } from './report';
import { STEP, Studio } from './studio';
import { centre, type Top } from './top';
import { Tracker, between, outfitOf, type Look, type Outfit, type Person } from './track';
import { BENCH, CHAIR, inside, type Box, type Det } from './vision';

export const ROLE = { client: '#8ecbff', serveur: '#ffe584', debout: '#dfe9e7' } as const;
const COLOR: Record<TableStatus, string> = { free: '#3fdc96', busy: '#ff6b73', dirty: '#ffab45' }, DARK = '#08242b', FONT = 'Figtree,system-ui,sans-serif';
export interface Show { chairs: boolean; people: boolean; trails: boolean; blur: boolean }
export type Pick = { table: number } | { person: Person } | null;
type Answer = { type: 'ready' } | { type: 'error'; text: string } | { type: 'dets'; run: number; ms: number; dets: Det[]; weak: Det[]; gpu: boolean };

export class Player {
  phase: 'load' | 'find' | 'play' | 'error' = 'load';
  error = ''; ms = 0; gpu = false; done = 0; total = 0; waiting = true; wanted = true; loops = 0; zoom = 1;
  studio: Studio | null = null;
  show: Show = { chairs: true, people: true, trails: false, blur: true };
  pick: Pick = null; drag: Box | null = null; /** Zone en cours de tracé. */ fence: Pt[] | null = null; people: Person[] = [];
  private video = document.createElement('video'); private scan = document.createElement('video');
  private worker: Worker; private run = 0; private frames: Look[] = []; private asks = new Map<number, (a: { dets: Det[]; weak: Det[] }) => void>(); private ready!: Promise<void>;
  private shot = document.createElement('canvas'); private pixels = this.shot.getContext('2d', { willReadFrequently: true })!; private tiny = document.createElement('canvas'); private tinyCtx = this.tiny.getContext('2d')!;
  /** Contours : 'non' si le modèle manque, les tables gardent alors leur rectangle. */ contours: 'attente' | 'oui' | 'non' = 'attente';
  private tracer: Worker; private tracing = false; private tries = new Map<number, number>(); private nextTrace = 0;
  private step = STEP; private k = -1; private raf = 0; private painted = 0; private reportKey = ''; private reported: TableReport[] = []; private dead = false; private trails = new Map<number, { x: number; y: number; at: number; role: string }[]>(); private heat = new Float32Array(48 * 27); private banner: { text: string; alert: boolean; until: number } | null = null; private recorder: MediaRecorder | null = null;

  /** `slow` : un time-lapse se regarde au ralenti pour retrouver un rythme normal. */
  constructor(private canvas: HTMLCanvasElement, private src: string, private slow: number, private now: number, private opened: (s: Studio) => void) {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.ready = new Promise((ok, no) => {
      this.worker.onerror = () => no(new Error("Le détecteur n'a pas pu démarrer dans ce navigateur."));
      this.worker.onmessage = (e: MessageEvent<Answer>) => { const m = e.data; if (m.type === 'ready') return ok(); if (m.type === 'error') { no(new Error(m.text)); return this.fail(m.text); } this.ms = this.ms && m.gpu === this.gpu ? this.ms * 0.7 + m.ms * 0.3 : m.ms; this.gpu = m.gpu; this.asks.get(m.run)?.(m); this.asks.delete(m.run); };
    });
    this.tracer = new Worker(new URL('./outline.ts', import.meta.url), { type: 'module' }); this.tracer.onerror = () => { this.contours = 'non'; };
    this.tracer.onmessage = (e: MessageEvent<{ tops?: { id: number; top: Top }[]; error?: string }>) => { this.tracing = false; if (!e.data.tops) { this.contours = 'non'; return; } this.contours = 'oui'; this.studio?.outline(e.data.tops); };
    for (const v of [this.video, this.scan]) { v.muted = true; v.playsInline = true; v.preload = 'auto'; }
    this.video.onended = () => { this.loops++; this.video.currentTime = 0; if (this.wanted) void this.video.play(); };
    void this.open().catch((e: Error) => this.fail(e.message));
  }
  private fail(text: string) { if (this.dead) return; this.phase = 'error'; this.error = text; this.video.pause(); }
  close() { this.dead = true; cancelAnimationFrame(this.raf); this.recorder?.stop(); this.worker.terminate(); this.tracer.terminate(); for (const v of [this.video, this.scan]) { v.onended = null; v.pause(); v.removeAttribute('src'); v.load(); } if (this.src.startsWith('blob:')) URL.revokeObjectURL(this.src); }

  private async open() {
    /* L'exemple est chargé en entier : on peut alors se déplacer dedans sans attendre. */
    if (!this.src.startsWith('blob:')) { const r = await fetch(this.src); if (!r.ok || r.headers.get('content-type')?.includes('text/html')) throw new Error("Vidéo d'exemple absente. Lancez « npm run camera:model », puis rechargez la page."); const url = URL.createObjectURL(await r.blob()); if (this.dead) return URL.revokeObjectURL(url); this.src = url; }
    for (const v of [this.video, this.scan]) v.src = this.src;
    await Promise.all([this.video, this.scan].map((v) => new Promise<void>((ok, no) => { if (v.readyState >= 2) return ok(); v.onloadeddata = () => ok(); v.onerror = () => no(new Error('Ce navigateur ne sait pas lire cette vidéo. Essayez un fichier MP4.')); })));
    const d = this.video.duration; if (!Number.isFinite(d) || d <= 0) throw new Error('La durée de cette vidéo est illisible. Essayez un fichier MP4.');
    const big = Math.max(this.video.videoWidth, this.video.videoHeight), a = Math.min(1, 960 / big), b = Math.min(1, 1280 / big);
    this.shot.width = Math.round(this.video.videoWidth * a); this.shot.height = Math.round(this.video.videoHeight * a); this.zoom = b / a; this.canvas.width = Math.round(this.shot.width * this.zoom); this.canvas.height = Math.round(this.shot.height * this.zoom);
    this.step = STEP * this.slow; this.total = Math.max(1, Math.ceil((d - 0.05) / this.step)); this.phase = 'find'; this.loop();
    await this.ready; if (this.dead) return;
    /* Repérage : quelques images réparties dans la vidéo suffisent pour trouver les tables, même cachées un moment. */
    const finder = new Finder(), n = Math.min(8, this.total); for (let i = 0; i < n; i++) { finder.push((await this.look((i * d) / n)).dets); this.done = i + 1; if (this.dead) return; }
    this.studio = new Studio(this.shot.width, this.shot.height, this.now); this.studio.adopt(finder); this.opened(this.studio); this.done = 0; this.phase = 'play';
    /* Ordinateur lent : une image par seconde suffit, les cadres glissent entre les deux. */
    if (this.ms > 600) { this.studio.step = 1; this.step = this.slow; this.total = Math.max(1, Math.ceil((d - 0.05) / this.step)); }
    const tracker = new Tracker(this.studio.step);
    for (let k = 0; k < this.total; k++) { const { dets, weak, outfit } = await this.look(k * this.step); if (this.dead) return; this.frames[k] = tracker.push(dets, outfit, weak); this.done = k + 1; }
  }
  private async look(t: number): Promise<{ dets: Det[]; weak: Det[]; outfit: (b: Box) => Outfit | null }> {
    const v = this.scan, at = Math.min(t + 0.01, v.duration - 0.05); if (Math.abs(v.currentTime - at) > 1e-3) await new Promise<void>((ok) => { v.onseeked = () => ok(); v.currentTime = at; }); if (this.dead) return { dets: [], weak: [], outfit: () => null };
    const { width: w, height: h } = this.shot; this.pixels.drawImage(v, 0, 0, w, h); const im = this.pixels.getImageData(0, 0, w, h), id = ++this.run, px = im.data.slice().buffer;
    const { dets, weak } = await new Promise<{ dets: Det[]; weak: Det[] }>((ok) => { this.asks.set(id, ok); this.worker.postMessage({ run: id, px, w, h }, [px]); });
    return { dets, weak, outfit: (b) => outfitOf(im.data, w, h, b) };
  }

  /** Mesures sur tout ce qui est déjà analysé, refaites après une correction. */
  report(): TableReport[] {
    const s = this.studio; if (!s || !this.done || this.phase !== 'play') return []; const key = `${s.edits}/${this.done >= this.total ? 'fin' : Math.floor(this.done / 5)}`;
    if (key !== this.reportKey) { this.reportKey = key; this.reported = measure(this.frames.slice(0, this.done), s.zones, s.roles, s.step, this.slow); } return this.reported;
  }
  toggle() { this.wanted = !this.wanted; if (!this.wanted) this.video.pause(); }
  flash(text: string, alert: boolean) { this.banner = { text, alert, until: performance.now() + 5000 }; }
  get seconds() { return this.video.currentTime; }
  get duration() { return this.video.duration || 0; }
  /** Vitesse d'affichage, entre 0 et 1, par rapport au rythme choisi. */
  get rate() { return this.done >= this.total ? 1 : Math.max(0.0625 / this.slow, Math.min(1, (900 * (this.studio?.step ?? STEP)) / Math.max(1, this.ms))); }
  private loop = () => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.loop); const t = performance.now(); if (t - this.painted < 30) return; this.painted = t; /* 30 images par seconde suffisent, le reste du temps va à l'analyse. */
    if (this.phase !== 'play') return this.paint(0);
    const v = this.video, i = Math.min(this.total - 1, Math.floor(v.currentTime / this.step)), ok = this.frames[i] && (this.frames[i + 1] || i + 1 >= this.total), all = this.done >= this.total;
    if (!ok) { if (!v.paused) v.pause(); this.waiting = true; } else if (v.paused && this.wanted && !v.ended && (!this.waiting || all || this.done - i > 3)) { this.waiting = false; void v.play().catch(() => {}); }
    v.playbackRate = Math.max(0.0625, this.slow * this.rate);
    if (ok && i !== this.k) { const from = i > this.k && i - this.k < 4 ? this.k + 1 : i; for (let j = from; j <= i; j++) { this.studio!.show(this.frames[j]); this.remember(this.frames[j]); } this.k = i; }
    this.trace(t); this.paint(ok ? Math.min(1, v.currentTime / this.step - i) : 0, i);
  };
  private remember(l: Look) {
    const now = performance.now();
    for (const p of l.people) { const role = this.studio!.role(p).kind; if (role === 'client') continue; const x = (p.x1 + p.x2) / 2, y = p.y2, t = this.trails.get(p.id) ?? []; t.push({ x, y, at: now, role }); if (t.length > 40) t.shift(); this.trails.set(p.id, t); const c = Math.min(47, Math.max(0, Math.floor((x / this.shot.width) * 48))), r = Math.min(26, Math.max(0, Math.floor((y / this.shot.height) * 27))); this.heat[r * 48 + c]++; }
  }

  /** Demande le contour des tables sur l'image affichée, quelques fois dans la vidéo : le meilleur est gardé. */
  private trace(now: number) {
    if (this.tracing || this.contours === 'non' || now < this.nextTrace || this.video.seeking) return; const zones = this.studio!.zones.filter((z) => (this.tries.get(z.table!) ?? 0) < 6); if (!zones.length) return;
    this.tracing = true; this.nextTrace = now + 5000; for (const z of zones) this.tries.set(z.table!, (this.tries.get(z.table!) ?? 0) + 1); const { width: w, height: h } = this.shot;
    void createImageBitmap(this.video).then((px) => { if (this.dead) return px.close(); this.tracer.postMessage({ px, w, h, zones: zones.map((z) => ({ id: z.table!, box: { x1: z.x1, y1: z.y1, x2: z.x2, y2: z.y2 } })) } satisfies Ask, [px]); }, () => { this.tracing = false; });
  }
  /** Ce qui se trouve sous le doigt : la plus petite chose gagne. */
  hit(x: number, y: number): Pick {
    const on = (b: Box) => x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2, size = (b: Box) => (b.x2 - b.x1) * (b.y2 - b.y1);
    const list: { a: number; p: Pick }[] = [...(this.studio?.zones ?? []).filter(on).map((z) => ({ a: size(z), p: { table: z.table! } })), ...(this.show.people ? this.people.filter(on).map((p) => ({ a: size(p), p: { person: p } })) : [])];
    return list.sort((a, b) => a.a - b.a)[0]?.p ?? null;
  }

  private paint(k: number, i = 0) {
    const g = this.canvas.getContext('2d')!, { width: W, height: H } = this.shot, s = this.studio, now = performance.now(); g.setTransform(this.zoom, 0, 0, this.zoom, 0, 0); g.drawImage(this.video, 0, 0, W, H);
    if (this.phase !== 'play' || !s) { if (this.phase === 'find') { const y = ((now / 1600) % 1) * H, r = g.createLinearGradient(0, y - 60, 0, y); r.addColorStop(0, 'rgba(63,220,150,0)'); r.addColorStop(1, 'rgba(63,220,150,.45)'); g.fillStyle = r; g.fillRect(0, y - 60, W, 60); } return; }
    const look = this.frames[i], people = (this.people = between(look, this.frames[i + 1], k)), u = Math.max(W, H) / 960, tag = (text: string, x: number, y: number, bg: string, ink = DARK, size = 15) => { g.font = `700 ${size * u}px ${FONT}`; const w = g.measureText(text).width + 12 * u, h = size * 1.55 * u, X = Math.max(0, Math.min(W - w, x)), Y = Math.max(0, Math.min(H - h, y - h)); g.fillStyle = bg; g.beginPath(); g.roundRect(X, Y, w, h, 5 * u); g.fill(); g.fillStyle = ink; g.textBaseline = 'middle'; g.fillText(text, X + 6 * u, Y + h / 2 + u * 0.5); };
    if (this.show.blur) for (const p of people) {
      const w = p.x2 - p.x1, h = p.y2 - p.y1, hh = Math.min(h * 0.44, w), x = Math.max(0, p.x1), y = Math.max(0, p.y1 - hh * 0.12), bw = Math.min(W - x, w), bh = Math.min(H - y, hh * 1.1), z = this.video.videoWidth / W; if (bw < 2 || bh < 2) continue;
      this.tiny.width = Math.max(2, Math.min(8, bw >> 3)); this.tiny.height = Math.max(2, Math.min(6, bh >> 3)); this.tinyCtx.drawImage(this.video, x * z, y * z, bw * z, bh * z, 0, 0, this.tiny.width, this.tiny.height); g.save(); g.beginPath(); g.roundRect(x, y, bw, bh, Math.min(bw, bh) * 0.38); g.clip(); g.drawImage(this.tiny, x, y, bw, bh); g.restore();
    }
    if (this.show.trails) {
      const top = Math.max(4, ...this.heat); for (let c = 0; c < this.heat.length; c++) { const v = this.heat[c] / top; if (v < 0.04) continue; const x = ((c % 48) + 0.5) * (W / 48), y = (Math.floor(c / 48) + 0.5) * (H / 27), r = 34 * u, f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, `rgba(255,171,69,${0.15 + 0.4 * v})`); f.addColorStop(1, 'rgba(255,171,69,0)'); g.fillStyle = f; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
      for (const t of this.trails.values()) { const q = t.filter((p) => now - p.at < 9000); if (q.length < 2) continue; g.strokeStyle = ROLE[q.at(-1)!.role as keyof typeof ROLE]; g.lineWidth = 3 * u; g.setLineDash([2 * u, 6 * u]); g.lineCap = 'round'; g.beginPath(); q.forEach((p, n) => (n ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); g.setLineDash([]); }
    }
    if (this.show.chairs && look) for (const d of look.dets) {
      if (d.c !== CHAIR && !BENCH.has(d.c)) continue; const used = people.some((p) => inside(d, p) > 0.45), c = 9 * u; g.strokeStyle = used ? 'rgba(255,255,255,.45)' : '#fff'; g.lineWidth = (used ? 1.5 : 2.5) * u; g.beginPath();
      for (const [x, y, a, b] of [[d.x1, d.y1, 1, 1], [d.x2, d.y1, -1, 1], [d.x1, d.y2, 1, -1], [d.x2, d.y2, -1, -1]]) { g.moveTo(x + a * c, y); g.lineTo(x, y); g.lineTo(x, y + b * c); } g.stroke(); if (!used) tag(BENCH.has(d.c) ? 'banquette' : 'chaise', d.x1, d.y2 + 9 * u, 'rgba(8,36,43,.72)', '#fff', 11);
    }
    /* Objets personnels : seulement près d'une table sans client, là où ils peuvent être oubliés. */
    for (const d of s.things) { const t = s.state.tables.find((x) => x.id === s.zones[d.zone]?.table); if (!t || t.status === 'busy') continue; g.strokeStyle = '#ffe584'; g.lineWidth = (t.forgotten ? 4 : 2) * u; g.beginPath(); g.roundRect(d.x1, d.y1, d.x2 - d.x1, d.y2 - d.y1, 6 * u); g.stroke(); tag(d.name + (t.forgotten ? ' oublié' : ''), d.x1, d.y2 + 20 * u, '#ffe584', DARK, 12); }
    const middle = (b: Box) => [(b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2] as const;
    if (this.show.people) for (const p of people) {
      const r = s.role(p), col = ROLE[r.kind], z = s.zones[s.at.get(p.id) ?? nearest(p, s.zones, true)], on = this.pick && 'person' in this.pick && this.pick.person.id === p.id; g.strokeStyle = col; g.lineWidth = (on ? 5 : 2.5) * u; g.setLineDash(r.sure || r.kind === 'client' ? [] : [7 * u, 5 * u]); g.beginPath(); g.roundRect(p.x1, p.y1, p.x2 - p.x1, p.y2 - p.y1, 8 * u); g.stroke(); g.setLineDash([]);
      if (z && r.kind === 'client') { const [x, y] = middle(z); g.globalAlpha = 0.7; g.lineWidth = 2 * u; g.beginPath(); g.moveTo((p.x1 + p.x2) / 2, p.y1 + (p.y2 - p.y1) * 0.55); g.lineTo(x, y); g.stroke(); g.globalAlpha = 1; }
      tag(r.kind === 'serveur' ? (r.sure ? 'serveur' : 'serveur ?') : r.kind === 'client' ? 'client' : 'debout', p.x1, p.y1 + 9 * u, col, DARK, 12);
    }
    s.zones.forEach((z, n) => {
      const t = s.state.tables.find((x) => x.id === z.table); if (!t) return; const hot = urgent(s.state, t), held = s.state.queue.find((q) => q.id === t.heldFor), col = held ? '#ffe584' : COLOR[t.status], beat = 0.5 + 0.5 * Math.sin(now / 160), on = this.pick && 'table' in this.pick && this.pick.table === t.id, w = z.x2 - z.x1;
      const top = z.top?.poly; g.fillStyle = col; g.globalAlpha = (top ? 0.26 : 0) + (hot ? 0.18 + 0.3 * beat : 0.16); g.lineJoin = 'round'; g.beginPath(); if (top) { top.forEach((a, k) => (k ? g.lineTo(a.x, a.y) : g.moveTo(a.x, a.y))); g.closePath(); } else g.roundRect(z.x1, z.y1, w, z.y2 - z.y1, 9 * u); g.fill(); g.globalAlpha = 1; g.strokeStyle = col; g.lineWidth = (on ? 6 : hot ? 3 + 4 * beat : 3) * u; g.stroke();
      const text = tableLabel(s.state, t).replace('réservée', `gardée pour ${held?.name ?? ''}`); tag(`${text} · ${t.status === 'busy' ? t.guests : 0}/${t.seats}`, z.x1, top ? Math.min(...top.map((a) => a.y)) - 2 * u : z.y1, hot ? '#ff2f3d' : col, hot ? '#fff' : DARK, 16);
      if (top && t.status === 'busy') {
        const c = centre(top), tall = Math.max(...top.map((a) => a.y)) - Math.min(...top.map((a) => a.y)), f = Math.min(30 * u, Math.max(13 * u, tall * 0.42)); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.strokeStyle = 'rgba(8,36,43,.8)';
        for (const [text, size, y] of [[String(t.guests), f, c.y - f * 0.35], [mmss(s.state.now - t.since), f * 0.6, c.y + f * 0.5]] as const) { g.font = `800 ${size}px ${FONT}`; g.lineWidth = size * 0.22; g.strokeText(text, c.x, y); g.fillText(text, c.x, y); } g.textAlign = 'left';
      }
      if (t.status === 'busy' && t.visitedAt == null) { const part = Math.min(1, (s.state.now - t.since) / (s.state.settings.delay * 60)); g.fillStyle = 'rgba(8,36,43,.7)'; g.fillRect(z.x1, z.y2 - 7 * u, w, 7 * u); g.fillStyle = isLate(s.state, t) ? '#ff2f3d' : '#fff'; g.fillRect(z.x1, z.y2 - 7 * u, w * part, 7 * u); }
      else if (s.seen[n]?.plates) tag(`vaisselle ${s.seen[n].plates}`, z.x1, z.y2, 'rgba(8,36,43,.72)', '#fff', 11);
    });
    const outline = (q: Pt[], closed: boolean, dots: boolean, col: string) => { g.strokeStyle = col; g.lineWidth = 2.5 * u; g.setLineDash([9 * u, 6 * u]); g.beginPath(); q.forEach((a, n) => (n ? g.lineTo(a.x, a.y) : g.moveTo(a.x, a.y))); if (closed) g.closePath(); g.stroke(); g.setLineDash([]); if (dots) for (const a of q) { g.fillStyle = '#fff'; g.beginPath(); g.arc(a.x, a.y, 6 * u, 0, 7); g.fill(); g.strokeStyle = DARK; g.stroke(); } };
    for (const z of s.zones) if (z.poly) outline(z.poly, true, this.pick != null && 'table' in this.pick && this.pick.table === z.table, '#fff'); if (this.fence) outline(this.fence, false, true, '#ffe584');
    if (this.drag) { const d = this.drag; g.strokeStyle = '#fff'; g.lineWidth = 2 * u; g.setLineDash([8, 6]); g.strokeRect(d.x1, d.y1, d.x2 - d.x1, d.y2 - d.y1); g.setLineDash([]); }
    if (this.banner && now < this.banner.until) { const b = this.banner; g.font = `700 ${19 * u}px ${FONT}`; tag(b.text, (W - g.measureText(b.text).width) / 2, 46 * u, b.alert ? '#ff2f3d' : '#effaf7', b.alert ? '#fff' : DARK, 19); }
  }

  get recording() { return !!this.recorder; }
  /** Enregistre ce qui s'affiche, cadres et flou compris. */
  record() {
    if (this.recorder) { this.recorder.stop(); return; }
    const type = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)), r = (this.recorder = new MediaRecorder(this.canvas.captureStream(25), { mimeType: type, videoBitsPerSecond: 6e6 })), parts: Blob[] = [];
    r.ondataavailable = (e) => parts.push(e.data);
    r.onstop = () => { this.recorder = null; if (!parts.length || this.dead) return; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(parts, { type })); a.download = `tablevive-extrait.${type?.includes('mp4') ? 'mp4' : 'webm'}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); };
    r.start(1000);
  }
}
