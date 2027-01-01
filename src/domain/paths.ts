import { doorPoints, footprint, toLocal, type Layout, type P, type TableSpec } from './layout';

/** Grille de circulation : où l'on peut marcher, et comment aller d'un point à un autre. */
export class Walkway {
  static readonly cell = 0.25;
  readonly nx: number; readonly nz: number;
  private blocked: Uint8Array; private reach: Uint8Array;
  constructor(private l: Layout) {
    const c = Walkway.cell;
    this.nx = Math.round(l.w / c); this.nz = Math.round(l.d / c);
    this.blocked = new Uint8Array(this.nx * this.nz); this.reach = new Uint8Array(this.nx * this.nz);
    for (let i = 0; i < this.blocked.length; i++) this.blocked[i] = this.hits(this.at(i)) ? 1 : 0;
    const start = this.nearest(doorPoints(l).inside, this.blocked, 0);
    if (start < 0) return;
    const todo = [start]; this.reach[start] = 1;
    while (todo.length) for (const [n] of this.around(todo.pop()!)) if (!this.reach[n]) { this.reach[n] = 1; todo.push(n); }
  }
  private at(i: number): P { const c = Walkway.cell; return { x: ((i % this.nx) + 0.5) * c - this.l.w / 2, z: (Math.floor(i / this.nx) + 0.5) * c - this.l.d / 2 }; }
  private hits(p: P) {
    const { w, d, tables, items } = this.l, g = 0.2;
    if (Math.abs(p.x) > w / 2 - 0.25 || Math.abs(p.z) > d / 2 - 0.25) return true;
    for (const t of tables) { const q = toLocal(t, p), f = footprint(t); if (t.shape === 'ronde' ? Math.hypot(q.x, q.z) < f.hw + 0.1 : Math.abs(q.x) < f.hw + 0.1 && Math.abs(q.z) < f.hd + 0.1) return true; }
    for (const o of items) { const q = toLocal(o, p), hd = o.kind === 'bar' ? 0.4 : o.kind === 'mur' ? 0.08 : 0.3, hl = o.kind === 'plante' ? 0.3 : o.len / 2; if (Math.abs(q.x) < hl + g && Math.abs(q.z) < hd + g) return true; }
    return false;
  }
  private around(i: number): [number, number][] {
    const x = i % this.nx, z = Math.floor(i / this.nx), o: [number, number][] = [], ok = (a: number, b: number) => a >= 0 && b >= 0 && a < this.nx && b < this.nz && !this.blocked[b * this.nx + a];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if ((a || b) && ok(x + a, z + b) && (!a || !b || (ok(x + a, z) && ok(x, z + b)))) o.push([(z + b) * this.nx + x + a, a && b ? 1.414 : 1]);
    return o;
  }
  private nearest(p: P, grid: Uint8Array, want: number) {
    let best = -1, bd = Infinity;
    for (let i = 0; i < grid.length; i++) if (grid[i] === want) { const q = this.at(i), d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  /** Case accessible depuis l'entrée la plus proche de `p`. */
  spot(p: P): P { const i = this.nearest(p, this.reach, 1); return i < 0 ? { x: p.x, z: p.z } : this.at(i); }
  canReach(t: TableSpec) { const s = this.spot(t), f = footprint(t); return Math.hypot(s.x - t.x, s.z - t.z) < Math.max(f.hw, f.hd) + 0.8 && this.reach.some(Boolean); }
  /** Places d'attente près de l'entrée, espacées, sans bloquer la porte. */
  queueSpots(n: number): P[] {
    const d = doorPoints(this.l).inside, all: [number, P][] = [];
    this.reach.forEach((r, i) => { if (r) { const p = this.at(i), k = Math.hypot(p.x - d.x, p.z - d.z); if (k > 0.9) all.push([k, p]); } });
    all.sort((a, b) => a[0] - b[0]); const out: P[] = [];
    for (const [, p] of all) { if (out.length >= n) break; if (out.every((q) => Math.hypot(p.x - q.x, p.z - q.z) > 0.6)) out.push(p); }
    return out;
  }
  private clear(a: P, b: P) { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.12); for (let i = 1; i < n; i++) { const x = Math.floor((a.x + ((b.x - a.x) * i) / n + this.l.w / 2) / Walkway.cell), z = Math.floor((a.z + ((b.z - a.z) * i) / n + this.l.d / 2) / Walkway.cell); if (this.blocked[z * this.nx + x] !== 0) return false; } return true; }
  /** Chemin lissé (A*). Les deux bouts sont ramenés sur des cases accessibles. */
  path(from: P, to: P): P[] {
    const s = this.nearest(from, this.reach, 1), g = this.nearest(to, this.reach, 1);
    if (s < 0 || g < 0) return [to];
    const G = this.at(g), h = (i: number) => { const p = this.at(i); return Math.hypot(p.x - G.x, p.z - G.z) / Walkway.cell; };
    const cost = new Map([[s, 0]]), prev = new Map<number, number>(), open: [number, number][] = [[h(s), s]], done = new Set<number>();
    const push = (e: [number, number]) => { let i = open.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (open[p][0] <= open[i][0]) break; [open[p], open[i]] = [open[i], open[p]]; i = p; } };
    const pop = () => { const r = open[0], e = open.pop()!; if (open.length) { open[0] = e; for (let i = 0; ; ) { let c = 2 * i + 1; if (c >= open.length) break; if (c + 1 < open.length && open[c + 1][0] < open[c][0]) c++; if (open[i][0] <= open[c][0]) break; [open[c], open[i]] = [open[i], open[c]]; i = c; } } return r[1]; };
    while (open.length) { const c = pop(); if (c === g) break; if (done.has(c)) continue; done.add(c); for (const [n, k] of this.around(c)) { const v = cost.get(c)! + k; if (v < (cost.get(n) ?? Infinity)) { cost.set(n, v); prev.set(n, c); push([v + h(n), n]); } } }
    const raw: P[] = []; for (let c: number | undefined = g; c !== undefined; c = prev.get(c)) raw.unshift(this.at(c));
    const out = [raw[0]]; let i = 0; while (i < raw.length - 1) { let j = raw.length - 1; while (j > i + 1 && !this.clear(raw[i], raw[j])) j--; out.push(raw[j]); i = j; }
    return out;
  }
}
