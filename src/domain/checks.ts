import { footprint, rad, toLocal, toWorld, type Layout, type P, type TableSpec } from './layout';
import { Walkway } from './paths';

export const CAMERA_FOV = { h: 84, v: 56 };
function crosses(a: P, b: P, c: P, d: P) { const s = (p: P, q: P, r: P) => Math.sign((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x)); return s(a, b, c) !== s(a, b, d) && s(c, d, a) !== s(c, d, b); }
/** La caméra voit-elle cette table ? Champ de vision, puis murs intérieurs. Les personnes ne sont pas prises en compte. */
export function cameraSees(l: Layout, t: TableSpec): boolean {
  const c = l.camera, dx = t.x - c.x, dz = t.z - c.z, flat = Math.hypot(dx, dz), yaw = rad(c.rot), tl = rad(c.tilt);
  const fx = Math.sin(yaw), fz = Math.cos(yaw), fwd = dx * fx + dz * fz, side = dx * fz - dz * fx, down = c.h - 0.75;
  const depth = fwd * Math.cos(tl) + down * Math.sin(tl), up = fwd * Math.sin(tl) - down * Math.cos(tl);
  if (depth <= 0.2 || Math.abs(side) / depth > Math.tan(rad(CAMERA_FOV.h / 2)) || Math.abs(up) / depth > Math.tan(rad(CAMERA_FOV.v / 2))) return false;
  return flat < 0.01 || !l.items.some((o) => o.kind === 'mur' && crosses(c, t, toWorld(o, -o.len / 2, 0), toWorld(o, o.len / 2, 0)));
}
function corners(t: TableSpec) { const f = footprint(t); return [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]].map(([a, b]) => toWorld(t, a * (f.hw - 0.05), b * (f.hd - 0.05))); }
function inside(t: TableSpec, p: P) { const q = toLocal(t, p), f = footprint(t); return t.shape === 'ronde' ? Math.hypot(q.x, q.z) < f.hw : Math.abs(q.x) < f.hw && Math.abs(q.z) < f.hd; }
export interface Problem { text: string; table?: number }
/** Problèmes du plan, à montrer pendant l'édition. */
export function problems(l: Layout): Problem[] {
  const out: Problem[] = [], way = new Walkway(l);
  if (!l.tables.length) out.push({ text: 'Ajoutez au moins une table.' });
  l.tables.forEach((t, i) => {
    if (corners(t).some((p) => Math.abs(p.x) > l.w / 2 || Math.abs(p.z) > l.d / 2)) out.push({ text: `La table ${t.id} dépasse de la salle.`, table: t.id });
    for (const u of l.tables.slice(i + 1)) if (corners(t).some((p) => inside(u, p)) || corners(u).some((p) => inside(t, p))) out.push({ text: `Les tables ${t.id} et ${u.id} se touchent.`, table: t.id });
    for (const o of l.items) { const n = o.kind === 'plante' ? 1 : Math.ceil(o.len / 0.2); for (let i = 0; i <= n; i++) if (inside(t, toWorld(o, o.kind === 'plante' ? 0 : (i / n - 0.5) * o.len, 0))) { out.push({ text: `La table ${t.id} touche ${o.kind === 'mur' ? 'un mur' : o.kind === 'bar' ? 'le bar' : 'une plante'}.`, table: t.id }); break; } }
    if (!way.canReach(t)) out.push({ text: `La table ${t.id} est inaccessible depuis l'entrée.`, table: t.id });
  });
  return out;
}
