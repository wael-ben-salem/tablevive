/* Du contour d'une table à une forme simple : ses coins, et si elle est ronde. Sans DOM ni réseau. */
import type { Pt } from './room';
import type { Box } from './vision';

/** `score` : confiance, pour garder le meilleur contour vu dans la vidéo. */
export interface Top { poly: Pt[]; round: boolean; score: number }
const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const areaOf = (p: Pt[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;
export function hull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y), half = (list: Pt[]) => { const h: Pt[] = []; for (const q of list) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half([...p].reverse())];
}
/** Retire les sommets qui comptent le moins, jusqu'à `max`. */
function simplify(poly: Pt[], max: number): Pt[] { const p = [...poly]; while (p.length > max) { let k = 0, low = Infinity; p.forEach((b, i) => { const a = Math.abs(cross(p[(i || p.length) - 1], b, p[(i + 1) % p.length])); if (a < low) { low = a; k = i; } }); p.splice(k, 1); } return p; }
export const centre = (p: Pt[]): Pt => ({ x: (Math.min(...p.map((q) => q.x)) + Math.max(...p.map((q) => q.x))) / 2, y: (Math.min(...p.map((q) => q.y)) + Math.max(...p.map((q) => q.y))) / 2 });

/** `on` : les points de l'image qui font partie de la table, pied compris. `sure` : note donnée par le modèle. */
export function topOf(on: (x: number, y: number) => boolean, b: Box, w: number, h: number, sure: number): Top | null {
  const bw = b.x2 - b.x1, bh = b.y2 - b.y1, x0 = Math.max(0, Math.floor(b.x1 - 0.05 * bw)), x1 = Math.min(w, Math.ceil(b.x2 + 0.05 * bw)), y0 = Math.max(0, Math.floor(b.y1 - 0.08 * bh)), y1 = Math.min(h, Math.ceil(b.y2 + 0.05 * bh));
  const rows: { y: number; n: number }[] = []; for (let y = y0; y < y1; y++) { let n = 0; for (let x = x0; x < x1; x++) if (on(x, y)) n++; rows.push({ y, n }); }
  const width = Math.max(0, ...rows.map((r) => r.n)); if (width < 0.45 * bw || width < 8) return null;
  /* Le plateau est la bande large. Un pied ou une chaise, plus étroits, s'arrêtent là. */
  const k = rows.findIndex((r) => r.n === width); let from = k, to = k; while (from > 0 && rows[from - 1].n > 0.25 * width) from--; while (to < rows.length - 1 && rows[to + 1].n > 0.55 * width) to++;
  const pts: Pt[] = []; let n = 0; for (let y = rows[from].y; y <= rows[to].y; y++) { let a = -1, z = -1; for (let x = x0; x < x1; x++) if (on(x, y)) { n++; if (a < 0) a = x; z = x; } if (a >= 0) pts.push({ x: a, y }, { x: z + 1, y }, { x: a, y: y + 1 }, { x: z + 1, y: y + 1 }); }
  const p = hull(pts), area = areaOf(p), solid = area ? n / area : 0; if (solid < 0.66 || to - from < 3) return null;
  /* Ronde : quatre coins ne suffisent pas à la remplir (64 % pour un ovale, presque 100 % pour une table droite, même tournée). Une table coupée par le bord de l'image ne compte pas. */
  const wide = Math.max(...p.map((q) => q.x)) - Math.min(...p.map((q) => q.x)), cut = b.x1 < 4 || b.y1 < 4 || b.x2 > w - 4 || b.y2 > h - 4, round = !cut && areaOf(simplify(p, 4)) < 0.77 * area;
  return { poly: simplify(p, round ? 14 : 6), round, score: sure * solid * Math.min(1, wide / (0.8 * bw)) };
}
