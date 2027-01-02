/* Le plan du restaurant, en mètres. Origine au centre de la salle, x vers la droite, z vers l'avant. */
export type Wall = 'n' | 's' | 'e' | 'o';
export type Shape = 'carree' | 'ronde';
export type ItemKind = 'mur' | 'bar' | 'plante';
export interface TableSpec { id: number; x: number; z: number; rot: number; shape: Shape; seats: number }
export interface Item { id: number; kind: ItemKind; x: number; z: number; rot: number; len: number }
export interface CameraSpec { x: number; z: number; h: number; rot: number; tilt: number }
export interface Layout { name: string; w: number; d: number; door: { wall: Wall; at: number }; tables: TableSpec[]; items: Item[]; camera: CameraSpec }
export interface P { x: number; z: number }

export const rad = (d: number) => (d * Math.PI) / 180;
/** Passe un point du repère de l'objet au repère de la salle (même convention que three.js). */
export function toWorld(o: P & { rot: number }, lx: number, lz: number): P {
  const c = Math.cos(rad(o.rot)), s = Math.sin(rad(o.rot));
  return { x: o.x + lx * c + lz * s, z: o.z - lx * s + lz * c };
}
export function toLocal(o: P & { rot: number }, p: P): P {
  const c = Math.cos(rad(o.rot)), s = Math.sin(rad(o.rot)), dx = p.x - o.x, dz = p.z - o.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
/** Dimensions du plateau : demi-largeur et demi-profondeur, ou rayon. */
export function topSize(t: Pick<TableSpec, 'shape' | 'seats'>) {
  if (t.shape === 'ronde') { const r = t.seats <= 2 ? 0.42 : t.seats <= 4 ? 0.58 : t.seats <= 6 ? 0.78 : 0.95; return { hw: r, hd: r }; }
  return { hw: t.seats <= 2 ? 0.42 : 0.3 * Math.ceil(t.seats / 2), hd: 0.42 };
}
export interface Chair extends P { rot: number }
/** Chaises dans le repère de la table, tournées vers le plateau. */
export function localChairs(t: Pick<TableSpec, 'shape' | 'seats'>): Chair[] {
  const { hw, hd } = topSize(t), out: Chair[] = [];
  if (t.shape === 'ronde') {
    for (let i = 0; i < t.seats; i++) { const a = (i / t.seats) * Math.PI * 2 + Math.PI / 2, r = hw + 0.36; out.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, rot: (Math.atan2(-Math.cos(a), -Math.sin(a)) * 180) / Math.PI }); }
    return out;
  }
  const per = Math.ceil(t.seats / 2);
  for (let i = 0; i < t.seats; i++) { const front = i % 2 === 0, k = i >> 1; out.push({ x: (k - (per - 1) / 2) * 0.6, z: (front ? 1 : -1) * (hd + 0.36), rot: front ? 180 : 0 }); }
  return out;
}
export const chairs = (t: TableSpec): Chair[] => localChairs(t).map((c) => ({ ...toWorld(t, c.x, c.z), rot: t.rot + c.rot }));
export const haloRadius = (t: Pick<TableSpec, 'shape' | 'seats'>) => Math.max(topSize(t).hw + (t.shape === 'ronde' ? 0.75 : 0.25), 1.2);
/** Demi-emprise au sol avec les chaises. */
export function footprint(t: Pick<TableSpec, 'shape' | 'seats'>) { const { hw, hd } = topSize(t); return { hw: hw + (t.shape === 'ronde' ? 0.55 : 0.05), hd: hd + 0.55 }; }

export function doorPoints(l: Layout): { inside: P; outside: P; rot: number } {
  const { wall, at } = l.door, W = l.w / 2, D = l.d / 2;
  if (wall === 'n') return { inside: { x: at, z: -D + 0.6 }, outside: { x: at, z: -D - 0.9 }, rot: 0 };
  if (wall === 's') return { inside: { x: at, z: D - 0.6 }, outside: { x: at, z: D + 0.9 }, rot: 180 };
  if (wall === 'o') return { inside: { x: -W + 0.6, z: at }, outside: { x: -W - 0.9, z: at }, rot: 90 };
  return { inside: { x: W - 0.6, z: at }, outside: { x: W + 0.9, z: at }, rot: -90 };
}

const t = (id: number, x: number, z: number, seats: number, shape: Shape = 'carree', rot = 0): TableSpec => ({ id, x, z, rot, shape, seats });
export const TEMPLATES: Record<string, Layout> = {
  bistrot: {
    name: 'Bistrot', w: 15, d: 12, door: { wall: 'n', at: 5.8 },
    tables: [t(1, -5.5, -1.5, 2, 'ronde'), t(2, -2, -1.5, 4), t(3, 1.6, -1.5, 4), t(4, 5.4, -1.2, 2, 'ronde'), t(5, -5.3, 1.6, 4, 'ronde'), t(6, -1.6, 1.6, 6), t(7, 2.2, 1.6, 4), t(8, 5.6, 1.8, 4, 'ronde'), t(9, -5, 4.5, 4), t(10, -1, 4.5, 2), t(11, 2.2, 4.5, 2), t(12, 5.4, 4.6, 4)],
    items: [{ id: 1, kind: 'bar', x: -2, z: -4.4, rot: 0, len: 7 }, { id: 2, kind: 'plante', x: 6.9, z: 5.3, rot: 0, len: 0.6 }, { id: 3, kind: 'plante', x: 3.6, z: -5.4, rot: 0, len: 0.6 }],
    camera: { x: -7, z: 5.7, h: 3, rot: 135, tilt: 26 },
  },
  deuxSalles: {
    name: 'Deux salles', w: 18, d: 12, door: { wall: 's', at: -6.5 },
    tables: [t(1, -6.6, -2.6, 4), t(2, -3, -2.6, 4), t(3, -6.6, 0.6, 2, 'ronde'), t(4, -3, 0.6, 4, 'ronde'), t(5, 3.6, -3.4, 6), t(6, 7, -3, 4, 'ronde'), t(7, 3.6, 0, 8), t(8, 7.2, 1, 4, 'ronde'), t(9, 3, 3.8, 4), t(10, 6.8, 4.2, 6, 'ronde')],
    items: [{ id: 1, kind: 'mur', x: 0, z: -2.6, rot: 90, len: 6.6 }, { id: 2, kind: 'mur', x: 0, z: 4.9, rot: 90, len: 2 }, { id: 3, kind: 'bar', x: -4, z: -5, rot: 0, len: 5 }, { id: 4, kind: 'plante', x: -8.4, z: 5.3, rot: 0, len: 0.6 }],
    camera: { x: 8.7, z: 5.7, h: 3, rot: 222, tilt: 26 },
  },
  vide: { name: 'Mon restaurant', w: 12, d: 9, door: { wall: 's', at: 0 }, tables: [], items: [], camera: { x: -5.6, z: 4.2, h: 3, rot: 130, tilt: 28 } },
};

const num = (v: unknown, a: number, b: number, def = a) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : def; };
/** Rend sûr un plan venu d'un fichier, du réseau ou du stockage. `null` si ce n'est pas un plan. */
export function cleanLayout(raw: unknown): Layout | null {
  const r = raw as Partial<Layout> | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.tables) || !Array.isArray(r.items)) return null;
  const w = num(r.w, 5, 40, 12), d = num(r.d, 5, 40, 9), wall = (['n', 's', 'e', 'o'] as const).find((x) => x === r.door?.wall) ?? 's';
  const seen = new Set<number>(), len = (wall === 'n' || wall === 's' ? w : d) / 2 - 0.8;
  const uid = (v: unknown) => { let n = Math.round(num(v, 1, 999, 1)); while (seen.has(n)) n++; seen.add(n); return n; };
  const pos = (o: P) => ({ x: num(o?.x, -w / 2, w / 2, 0), z: num(o?.z, -d / 2, d / 2, 0) });
  const tables = r.tables.slice(0, 60).map((o): TableSpec => ({ id: uid(o?.id), ...pos(o), rot: num(o?.rot, -360, 360, 0), shape: o?.shape === 'ronde' ? 'ronde' : 'carree', seats: [2, 4, 6, 8].includes(o?.seats) ? o.seats : 4 }));
  seen.clear();
  const items = r.items.slice(0, 120).flatMap((o): Item[] => (['mur', 'bar', 'plante'].includes(o?.kind) ? [{ id: uid(o.id), kind: o.kind, ...pos(o), rot: num(o.rot, -360, 360, 0), len: num(o.len, 0.5, 30, 2) }] : []));
  const c = (r.camera ?? {}) as CameraSpec;
  return { name: String(r.name ?? 'Mon restaurant').slice(0, 40), w, d, door: { wall, at: num(r.door?.at, -len, len, 0) }, tables, items, camera: { ...pos(c), h: num(c.h, 1.8, 6, 3), rot: num(c.rot, -360, 360, 0), tilt: num(c.tilt, 5, 90, 26) } };
}
