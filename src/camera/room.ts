/* De ce que voit la caméra à des lectures par table. Sans DOM ni réseau. */
import type { Top } from './top';
import type { Reading } from '../domain/types';
import { BENCH, CHAIR, PERSON, TABLE, THINGS, inside, iou, isDish, overlap, type Box, type Det } from './vision';

export interface Zone extends Fenced { /** Contour du plateau, lu dans l'image. */ top?: Top; key: number; /** Numéro dans TableVive, choisi par un humain. */ table: number | null; byHand: boolean }
export interface Seen { guests: number; plates: number; seats: number; confidence: number; /** Quelqu'un passe devant : on ne sait pas. */ hidden: boolean; /** Objets personnels sans personne dessus. */ left: string[] }

export interface Pt { x: number; y: number }
/** Zone tracée à la main autour d'une table et de ses chaises. Elle remplace alors l'attribution automatique. */
export interface Fenced extends Box { poly?: Pt[] }
export function within(p: Pt, poly: Pt[]) { let on = false; poly.forEach((a, i) => { const b = poly[(i || poly.length) - 1]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on; }); return on; }

/** Table à laquelle se rattache une personne ou une chaise. Une seule au plus, sinon -1. */
export function nearest(b: Box, zones: Fenced[], person: boolean): number {
  const drawn = zones.findIndex((z) => z.poly && within({ x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 }, z.poly)); if (drawn >= 0) return drawn;
  const pw = b.x2 - b.x1, ph = b.y2 - b.y1; let best = -1, top = -0.1;
  zones.forEach((z, i) => {
    if (z.poly) return; const w = z.x2 - z.x1, h = z.y2 - z.y1;
    if (pw < 0.2 * Math.min(w, h * 3)) return; // bien plus petit que la table : quelqu'un au loin
    if (person && pw > 1.3 * w) return; // bien plus large que la table : quelqu'un devant, pas à cette table
    if (person && b.y2 < z.y1 - 0.12 * ph) return; // entièrement au-dessus du plateau
    if (person && b.y2 > z.y2 + 0.6 * ph) return; // pieds loin devant la table : quelqu'un passe près de la caméra
    const mx = 0.35 * pw + 0.08 * w, my = 0.2 * ph, e = { x1: z.x1 - mx, y1: z.y1 - my, x2: z.x2 + mx, y2: z.y2 + my }, near = inside(b, e);
    if (near < 0.18) return;
    const score = near - (0.6 * Math.abs(b.y2 - 0.35 * ph - (z.y1 + z.y2) / 2)) / (ph + h); if (score > top) { top = score; best = i; }
  });
  return best;
}

/** Table où se trouve un objet : dessus, sur une chaise ou au pied. */
export function thingAt(b: Box, zones: Fenced[]): number {
  const x = (b.x1 + b.x2) / 2, y = (b.y1 + b.y2) / 2; let best = -1, near = 1.3;
  zones.forEach((z, i) => { if (z.poly) { if (near > 0 && within({ x, y }, z.poly)) { near = 0; best = i; } return; } const w = z.x2 - z.x1, h = z.y2 - z.y1; if (overlap(b, z) > 0.4 * w * h) return; /* presque toute la table : un plateau sombre pris pour un ordinateur */ const far = Math.hypot((x - (z.x1 + z.x2) / 2) / (0.85 * w), (y - (z.y1 + z.y2) / 2) / (0.6 * h + 0.25 * w)); if (far < near) { near = far; best = i; } }); return best;
}

/** Objet posé près d'une table, sans personne contre lui. */
export interface Thing extends Box { name: string; zone: number }
/** Dernier propriétaire vu d'un objet : la table de la personne qui le touchait. */
export interface Claim extends Box { zone: number; age: number }
/** Un objet contre quelqu'un est à lui. S'il touchait un client d'une autre table, il reste à ce client, même quand la caméra perd la personne un instant. */
export function things(zones: Fenced[], dets: Det[], claims: Claim[] = []): Thing[] {
  const people = dets.filter((d) => d.c === PERSON), out: Thing[] = []; for (const c of claims) c.age++;
  for (const d of dets) {
    if (!(d.c in THINGS)) continue;
    const owner = people.find((p) => { const mx = 0.25 * (p.x2 - p.x1), my = 0.15 * (p.y2 - p.y1); return overlap(d, { x1: p.x1 - mx, y1: p.y1 - my, x2: p.x2 + mx, y2: p.y2 + my }) > 0; }), old = claims.find((c) => iou(c, d) > 0.35);
    if (owner) { const at = nearest(owner, zones, true), c = { x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, zone: at, age: 0 }; if (old) Object.assign(old, c); else claims.push(c); continue; }
    const zone = thingAt(d, zones); if (zone < 0 || (old && old.age < 40 && old.zone >= 0 && old.zone !== zone)) continue; if (!out.some((o) => iou(o, d) > 0.5)) out.push({ x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, name: THINGS[d.c], zone });
  }
  return out;
}

/** Ce qui se passe à chaque table sur une image. */
export function observe(zones: Fenced[], dets: Det[], put: Thing[] = things(zones, dets)): Seen[] {
  const guests = zones.map((): Det[] => []), chairs = zones.map((): Det[] => []), plates = zones.map(() => 0), left = zones.map((_, i) => put.filter((t) => t.zone === i).map((t) => t.name)), others: Det[] = [];
  for (const d of dets) {
    if (d.c === PERSON) { const i = nearest(d, zones, true); if (i < 0) others.push(d); else guests[i].push(d); }
    else if (d.c === CHAIR || BENCH.has(d.c)) { const i = nearest(d, zones, false); if (i >= 0) chairs[i].push(d); }
    else if (isDish(d.c)) { const x = (d.x1 + d.x2) / 2, i = zones.findIndex((z) => x > z.x1 && x < z.x2 && d.y2 > z.y1 - 0.1 * (z.y2 - z.y1) && d.y2 < z.y2); if (i >= 0) plates[i]++; }
  }
  return zones.map((z, i) => {
    const n = guests[i].length, empty = chairs[i].filter((c) => !guests[i].some((g) => inside(c, g) > 0.45)), seats = n + empty.reduce((s, c) => s + (BENCH.has(c.c) ? 2 : 1), 0);
    const size = (z.x2 - z.x1) * (z.y2 - z.y1), hidden = n === 0 && others.some((o) => overlap(o, z) > 0.7 * size);
    return { guests: n, plates: plates[i], seats, confidence: n ? Math.min(1, Math.max(...guests[i].map((g) => g.s)) + 0.15) : 0.9, hidden, left: left[i] };
  });
}

const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
const keepLast = (m: Map<number, number[]>, key: number, v: number, max: number) => { const a = m.get(key) ?? []; a.push(v); if (a.length > max) a.shift(); m.set(key, a); return a; };

/** Installation : trouve les tables et estime leurs places, puis un humain confirme. */
export class Finder {
  zones: Zone[] = [];
  private tries: (Box & { age: number })[] = [];
  private refused: Box[] = [];
  private seats = new Map<number, number[]>();
  private key = 1;
  constructor(zones: Zone[] = []) { this.zones = zones; this.key = Math.max(0, ...zones.map((z) => z.key)) + 1; }
  add(b: Box, byHand: boolean) { this.zones = [...this.zones, { x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, key: this.key++, table: null, byHand }]; }
  remove(key: number) { const z = this.zones.find((x) => x.key === key); if (z) this.refused.push(z); this.zones = this.zones.filter((x) => x !== z); }
  assign(key: number, table: number | null) { this.zones = this.zones.map((z) => (z.key === key ? { ...z, table } : z)); }
  push(dets: Det[]) {
    this.tries = this.tries.filter((t) => t.age++ < 4);
    for (const d of dets) {
      if (d.c !== TABLE) continue;
      const i = this.zones.findIndex((z) => iou(z, d) > 0.35 || inside(z, d) > 0.7);
      if (i >= 0) { const z = this.zones[i]; if (!z.byHand && iou(z, d) > 0.35) this.zones[i] = { ...z, x1: z.x1 * 0.8 + d.x1 * 0.2, y1: z.y1 * 0.8 + d.y1 * 0.2, x2: z.x2 * 0.8 + d.x2 * 0.2, y2: z.y2 * 0.8 + d.y2 * 0.2 }; continue; }
      if (this.refused.some((z) => iou(z, d) > 0.3)) continue;
      const t = this.tries.find((t) => iou(t, d) > 0.45);
      if (d.s > 0.5 || t) { this.tries = this.tries.filter((x) => x !== t); this.add(d, false); } else this.tries.push({ x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, age: 0 });
    }
    observe(this.zones, dets).forEach((o, i) => { if (!o.hidden) keepLast(this.seats, this.zones[i].key, o.seats, 15); });
  }
  /** Places estimées, au nombre pair supérieur : la caméra ne voit souvent qu'un côté de la table. */
  estimate(key: number) { return Math.max(2, Math.ceil(median(this.seats.get(key) ?? []) / 2) * 2); }
}

/** Service : une lecture par table confirmée toutes les 5 secondes, résumé des images vues entre-temps.
 *  Le moteur en attend 3 pour installer des clients et 6 pour un départ : 15 et 30 secondes, même sur un ordinateur rapide. */
export const EVERY = 5000;
export class Counter {
  private seen: Seen[][];
  private claims: Claim[] = [];
  /** Objets de la dernière image. */
  things: Thing[] = [];
  constructor(private zones: Zone[]) { this.seen = zones.map(() => []); }
  push(dets: Det[]) { this.things = things(this.zones, dets, this.claims); this.claims = this.claims.filter((c) => c.age < 200); observe(this.zones, dets, this.things).forEach((o, i) => { if (!o.hidden) this.seen[i].push(o); }); }
  read(): Required<Reading>[] {
    return this.zones.flatMap((z, i) => {
      const a = this.seen[i]; this.seen[i] = []; if (z.table == null || !a.length) return [];
      const guests = median(a.map((o) => o.guests)), same = a.filter((o) => o.guests > 0 === guests > 0);
      return [{ id: z.table, guests, plates: median(a.map((o) => o.plates)), confidence: Math.round(median(same.map((o) => o.confidence)) * 100) / 100, left: [...new Set(a.flatMap((o) => o.left))].filter((n) => a.filter((o) => o.left.includes(n)).length * 2 >= a.length) }];
    });
  }
}

/* ---------- Installation enregistrée, en fractions de l'image ---------- */
/** Les tables non suivies (`table: null`) sont gardées : sans elles, leurs clients seraient comptés à la table voisine. */
export interface Install { zones: (Box & { table: number | null })[] }
export const toInstall = (zones: Zone[], w: number, h: number): Install => ({ zones: zones.map((z) => ({ x1: z.x1 / w, y1: z.y1 / h, x2: z.x2 / w, y2: z.y2 / h, table: z.table })) });
export const fromInstall = (i: Install, w: number, h: number): Zone[] => i.zones.map((z, k) => ({ key: k + 1, byHand: true, table: z.table, x1: z.x1 * w, y1: z.y1 * h, x2: z.x2 * w, y2: z.y2 * h }));
export function parseInstall(raw: string | null): Install | null {
  try {
    const r = JSON.parse(raw ?? 'null') as Install, ok = (v: unknown) => typeof v === 'number' && v >= -0.5 && v <= 1.5;
    const zones = r.zones.filter((z) => ok(z.x1) && ok(z.y1) && ok(z.x2) && ok(z.y2) && z.x2 > z.x1 && z.y2 > z.y1 && (z.table === null || Number.isInteger(z.table)));
    return zones.some((z) => z.table !== null) ? { zones } : null;
  } catch { return null; }
}
