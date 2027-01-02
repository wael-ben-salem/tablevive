/* Un service d'essai mené par une vidéo. Il utilise les vraies règles de TableVive, mais ne touche jamais au service en cours. */
import { Engine, newState } from '../domain/engine';
import { topSize, type Layout, type Shape, type TableSpec } from '../domain/layout';
import type { Action } from '../domain/types';
import { Counter, observe, type Finder, type Pt, type Seen, type Zone } from './room';
import { centre, type Top } from './top';
import { Roles, type Look, type Person, type Role } from './track';
import { PERSON } from './vision';

/** Secondes à l'écran entre deux images analysées, puis entre deux lectures envoyées au service. */
export const STEP = 0.5, READ = 1;

/** Plan déduit de l'image. La perspective est corrigée à partir de la taille des tables : plus une table est loin, plus elle est petite et haute dans l'image. */
export function planFrom(zones: Zone[], seats: (z: Zone) => number, w: number, h: number, shape: (z: Zone) => Shape = () => 'carree'): Layout {
  const list = zones.filter((z) => z.table != null), n = list.length, at = list.map((z) => (z.top ? centre(z.top.poly) : { x: (z.x1 + z.x2) / 2, y: (z.y1 + z.y2) / 2 }));
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length), my = mean(at.map((p) => p.y)), size = list.map((z) => z.x2 - z.x1), ms = mean(size), a = mean(at.map((p, i) => (p.y - my) * (size[i] - ms))) / (mean(at.map((p) => (p.y - my) ** 2)) || 1), low = Math.min(...at.map((p) => p.y));
  /* Hauteur de l'horizon : là où une table n'aurait plus de largeur. */
  const sky = Math.min(low - 0.15 * h, Math.max(-h, n > 2 && a > 0.05 ? my - ms / a : -0.25 * h)), far = at.map((p) => h / (p.y - sky)), near = Math.min(...far), deep = Math.max(...far) - near, span = Math.max(deep, 0.3 * mean(far)), side = at.map((p, i) => ((p.x - w / 2) / w) * far[i]), wide = Math.max(0.3 * mean(far), ...side.map(Math.abs));
  const z0 = far.map((t) => (deep / 2 - (t - near)) / span), rows = [...z0.keys()].sort((i, k) => z0[i] - z0[k]);
  /* Des tables presque à la même distance forment une rangée. */
  let count = 0, most = 1; for (let i = 0; i < n;) { let k = i + 1; while (k < n && z0[rows[k]] - z0[rows[i]] < 0.13) k++; count++; most = Math.max(most, k - i); const r = rows.slice(i, k), m = mean(r.map((q) => z0[q])); for (const q of r) z0[q] = m; i = k; }
  const W = Math.max(8, Math.min(20, 4 + most * 2.7)), D = Math.max(7, Math.min(18, 3.4 + count * 2.6));
  const tables = list.map((z, i): TableSpec => ({ id: z.table!, x: (side[i] / wide) * (W / 2 - 1.5), z: z0[i] * (D - 3), rot: 0, shape: shape(z), seats: Math.max(2, Math.min(8, Math.ceil(seats(z) / 2) * 2)) }));
  /* Deux tables proches sur l'image se recouvriraient sur le plan : on les écarte. */
  for (let k = 0; k < 80; k++) tables.forEach((a, i) => tables.slice(i + 1).forEach((b) => {
    const dx = b.x - a.x || 0.01, dz = b.z - a.z || 0.01, over = 1 - Math.hypot(dx / (topSize(a).hw + topSize(b).hw + 0.9), dz / 2.5); if (over <= 0) return;
    const d = Math.hypot(dx, dz), px = (dx / d) * over * 0.7, pz = (dz / d) * over * 0.7; a.x -= px; a.z -= pz; b.x += px; b.z += pz;
    for (const t of [a, b]) { t.x = Math.max(1.3 - W / 2, Math.min(W / 2 - 1.3, t.x)); t.z = Math.max(1.3 - D / 2, Math.min(D / 2 - 1.3, t.z)); }
  }));
  return { name: 'Salle de la vidéo', w: W, d: D, door: { wall: 's', at: W / 2 - 1.5 }, tables, items: [], camera: { x: 0, z: D / 2 - 0.3, h: 3, rot: 180, tilt: 38 } };
}

export class Studio {
  readonly roles = new Roles();
  readonly engine: Engine;
  zones: Zone[] = [];
  seen: Seen[] = [];
  /** Table (rang dans `zones`) de chaque personne visible, par numéro de suivi. */
  at = new Map<number, number>();
  /** Secondes à l'écran entre deux images analysées. */
  step = STEP;
  /** Secondes de service pour une seconde à l'écran. */
  pace = 20;
  private counter = new Counter([]);
  private readAt = 0;
  /** Change à chaque correction humaine : le bilan est alors refait. */
  edits = 0;
  /** Présence d'un serveur sûr à chaque table : depuis, absent depuis, passage déjà compté. */
  private near = new Map<number, { on: number; off: number; told: boolean }>();
  private full = new Set<number>();
  private seats = new Map<number, number>();
  /** Forme choisie par un humain. Sinon, celle lue dans l'image. */
  private shapes = new Map<number, Shape>();
  constructor(private w: number, private h: number, now: number) { this.engine = new Engine(Object.assign(newState({ name: 'Salle de la vidéo', w: 8, d: 7, door: { wall: 's', at: 0 }, tables: [], items: [], camera: { x: 0, z: 3, h: 3, rot: 180, tilt: 26 } }, { demo: false, now }), { speed: 1 })); }
  get state() { return this.engine.state; }
  get things() { return this.counter.things; }
  dispatch(a: Action) { this.engine.dispatch(a); }

  /** Tables trouvées sur les premières images, numérotées du fond vers l'avant. */
  adopt(finder: Finder) {
    this.zones = [...finder.zones].sort((a, b) => a.y2 - b.y2 || a.x1 - b.x1).map((z, i) => ({ ...z, table: i + 1 }));
    for (const z of this.zones) this.seats.set(z.table!, finder.estimate(z.key)); this.plan();
  }
  add(b: Pick<Zone, 'x1' | 'y1' | 'x2' | 'y2'>) { const id = Math.max(0, ...this.zones.map((z) => z.table!)) + 1; this.zones = [...this.zones, { ...b, key: 1000 + id, table: id, byHand: true }]; this.seats.set(id, 4); this.edits++; this.plan(); return id; }
  remove(id: number) { this.zones = this.zones.filter((z) => z.table !== id); this.edits++; this.plan(); }
  resize(id: number, seats: number) { this.seats.set(id, seats); this.edits++; this.plan(); }
  shapeOf(z: Zone): Shape { return this.shapes.get(z.table!) ?? (z.top?.round ? 'ronde' : 'carree'); }
  reshape(id: number, shape: Shape) { this.shapes.set(id, shape); this.edits++; this.draw(); }
  /** Contours lus dans l'image. Le meilleur reste : plus tard, un client peut cacher la table. */
  outline(tops: { id: number; top: Top }[]) {
    let news = false; for (const { id, top } of tops) { const z = this.zones.find((x) => x.table === id); if (z && top.score > (z.top?.score ?? 0) + 0.04) { z.top = top; news = true; } } if (news) this.draw();
  }
  /** Zone tracée point par point autour d'une table. `null` : retour à l'attribution automatique. */
  fence(id: number, poly: Pt[] | null) { this.zones = this.zones.map((z) => (z.table === id ? { ...z, poly: poly ?? undefined } : z)); this.edits++; this.counter = new Counter(this.zones); }
  tell(p: Person, kind: 'client' | 'serveur' | null) { this.roles.tell(p, kind); this.edits++; }
  /** Zones corrigées, en fractions de l'image, pour retrouver la même vidéo. */
  save(): string { const { w, h } = this; return JSON.stringify(this.zones.map((z) => ({ table: z.table, seats: this.seats.get(z.table!), shape: this.shapes.get(z.table!), x1: z.x1 / w, y1: z.y1 / h, x2: z.x2 / w, y2: z.y2 / h, poly: z.poly?.map((p) => ({ x: p.x / w, y: p.y / h })) }))); }
  restore(raw: string | null) {
    try {
      const { w, h } = this, ok = (...v: unknown[]) => v.every((x) => typeof x === 'number' && x >= -0.5 && x <= 1.5), list = (JSON.parse(raw ?? 'null') as (Zone & { seats: number; shape?: Shape })[]).filter((z) => ok(z.x1, z.y1, z.x2, z.y2) && Number.isInteger(z.table)); if (!list.length) return false;
      this.zones = list.map((z, i) => ({ key: i + 1, table: z.table, byHand: true, x1: z.x1 * w, y1: z.y1 * h, x2: z.x2 * w, y2: z.y2 * h, ...(Array.isArray(z.poly) && z.poly.length > 2 && z.poly.every((p) => ok(p.x, p.y)) && { poly: z.poly.map((p) => ({ x: p.x * w, y: p.y * h })) }) }));
      for (const z of list) { this.seats.set(z.table!, [2, 4, 6, 8].includes(z.seats) ? z.seats : 4); if (z.shape === 'ronde' || z.shape === 'carree') this.shapes.set(z.table!, z.shape); } this.plan(); return true;
    } catch { return false; }
  }
  private plan() { this.counter = new Counter(this.zones); this.near.clear(); this.draw(); this.seen = observe(this.zones, []); }
  private draw() { this.engine.dispatch({ type: 'layout', layout: planFrom(this.zones, (z) => this.seats.get(z.table!) ?? 4, this.w, this.h, (z) => this.shapeOf(z)) }); }

  role(p: Person): Role { return this.roles.of(p); }
  /** Une image analysée vient de passer à l'écran. */
  show(look: Look) {
    const at = this.roles.watch(look.people, this.zones); this.at = new Map(look.people.map((p, i) => [p.id, at[i]]));
    const roles = look.people.map((p) => this.role(p)), guests = look.people.filter((_, i) => roles[i].kind !== 'serveur').map((p) => ({ c: PERSON, s: p.s, x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2 })), dets = [...look.dets.filter((d) => d.c !== PERSON), ...guests];
    this.seen = observe(this.zones, dets); this.counter.push(dets); this.readAt += this.step;
    if (this.readAt >= READ) {
      this.readAt = 0; const list = this.counter.read();
      /* Plus de clients que de places estimées, deux fois de suite : la table est plus grande que prévu. */
      for (const r of list) { const n = this.seats.get(r.id) ?? 4, more = r.guests > n && r.confidence >= 0.6; if (more && this.full.has(r.id) && n < 8) { this.seats.set(r.id, Math.min(8, Math.ceil(r.guests / 2) * 2)); this.plan(); } if (more) this.full.add(r.id); else this.full.delete(r.id); }
      this.engine.dispatch({ type: 'detect', tables: list });
    }
    /* Seul un serveur montré par un humain, ou portant la même tenue, arrête une alerte. Il doit rester une seconde. */
    this.zones.forEach((z, i) => {
      const there = look.people.some((_, j) => at[j] === i && roles[j].kind === 'serveur' && roles[j].sure), n = this.near.get(z.table!) ?? { on: 0, off: 0, told: false }, t = this.state.tables.find((x) => x.id === z.table); this.near.set(z.table!, n);
      if (there) { n.on += this.step; n.off = 0; } else { n.off += this.step; if (n.off > 3) Object.assign(n, { on: 0, told: false }); return; }
      if (n.on > 1 && t?.status === 'busy' && (!n.told || t.visitedAt == null || t.call || t.unhappy)) { n.told = true; this.engine.dispatch({ type: 'visit', table: t.id }); }
    });
    this.engine.tick(this.step * this.pace);
  }
}
