import { create } from 'zustand';
import { haloRadius, type ItemKind, type Layout, type Shape } from '../domain/layout';

export type Pick = { type: 'table' | 'item'; id: number } | { type: 'camera' } | { type: 'door' } | null;
interface EditorStore { draft: Layout | null; past: Layout[]; future: Layout[]; pick: Pick; top: boolean }
export const useEditor = create<EditorStore>(() => ({ draft: null, past: [], future: [], pick: null, top: false }));
const set = useEditor.setState, get = useEditor.getState;
const copy = (l: Layout): Layout => structuredClone(l);

/** Charge le plan en service, sauf si un dessin est déjà commencé. */
export const open = (l: Layout) => { const s = get(); if (!s.draft || (!s.past.length && !s.future.length)) set({ draft: copy(l), past: [], future: [], pick: null }); };
export const replace = (l: Layout) => { checkpoint(); set({ draft: copy(l), pick: null }); };
/** À appeler avant une modification : un glissement complet compte pour un seul pas. */
export const checkpoint = () => { const d = get().draft; if (d) set((s) => ({ past: [...s.past.slice(-49), copy(d)], future: [] })); };
export const change = (f: (l: Layout) => void) => { const d = get().draft; if (!d) return; const n = copy(d); f(n); set({ draft: n }); };
export const edit = (f: (l: Layout) => void) => { checkpoint(); change(f); };
export const undo = () => set((s) => (s.past.length ? { draft: s.past.at(-1)!, past: s.past.slice(0, -1), future: [s.draft!, ...s.future], pick: null } : s));
export const redo = () => set((s) => (s.future.length ? { draft: s.future[0], future: s.future.slice(1), past: [...s.past, s.draft!], pick: null } : s));
export const select = (pick: Pick) => set({ pick });
export const setTop = (top: boolean) => set({ top });

const free = (ids: number[]) => { let n = 1; while (ids.includes(n)) n++; return n; };
/** Première place libre en partant du centre, pour que rien n'apparaisse sur un autre meuble. */
function place(l: Layout, r: number) {
  const all = [...l.tables.map((t) => ({ ...t, r: haloRadius(t) })), ...l.items.map((o) => ({ ...o, r: o.kind === 'plante' ? 0.4 : o.len / 2 }))];
  for (let k = 0; k < 900; k++) { const a = k * 2.4, d = Math.sqrt(k) * 0.55, x = Math.round(Math.cos(a) * d * 4) / 4, z = Math.round(Math.sin(a) * d * 4) / 4; if (Math.abs(x) < l.w / 2 - r && Math.abs(z) < l.d / 2 - r && all.every((o) => Math.hypot(o.x - x, o.z - z) > r + o.r + 0.2)) return { x, z }; }
  return { x: 0, z: 0 };
}
export function addTable(seats: number, shape: Shape) { const l = get().draft!, id = free(l.tables.map((t) => t.id)); edit((d) => { d.tables.push({ id, ...place(d, haloRadius({ seats, shape })), rot: 0, seats, shape }); }); select({ type: 'table', id }); }
export function addItem(kind: ItemKind) { const l = get().draft!, id = free(l.items.map((t) => t.id)); edit((d) => { d.items.push({ id, kind, ...place(d, kind === 'bar' ? 2 : kind === 'mur' ? 1.5 : 0.4), rot: 0, len: kind === 'bar' ? 4 : kind === 'mur' ? 3 : 0.6 }); }); select({ type: 'item', id }); }
export function remove() { const p = get().pick; if (p?.type === 'table') edit((l) => { l.tables = l.tables.filter((t) => t.id !== p.id); }); else if (p?.type === 'item') edit((l) => { l.items = l.items.filter((t) => t.id !== p.id); }); else return; select(null); }
export function duplicate() {
  const { pick: p, draft: l } = get(); if (!l || (p?.type !== 'table' && p?.type !== 'item')) return;
  const list = p.type === 'table' ? l.tables : l.items, o = list.find((t) => t.id === p.id)!, id = free(list.map((t) => t.id));
  edit((d) => { (p.type === 'table' ? d.tables : d.items).push({ ...o, ...place(d, 1.2), id } as never); }); select({ type: p.type, id });
}
/** Objet choisi dans un plan, pour le déplacer ou le tourner. */
export function target(l: Layout, p: Pick): { x: number; z: number; rot: number } | null { return p?.type === 'table' ? l.tables.find((t) => t.id === p.id) ?? null : p?.type === 'item' ? l.items.find((t) => t.id === p.id) ?? null : p?.type === 'camera' ? l.camera : null; }
const snap = (v: number, m: number) => Math.round(Math.min(m, Math.max(-m, v)) * 4) / 4;
export function moveTo(l: Layout, p: Pick, x: number, z: number) {
  if (p?.type === 'door') {
    const W = l.w / 2, D = l.d / 2, ds = { n: Math.abs(z + D), s: Math.abs(z - D), o: Math.abs(x + W), e: Math.abs(x - W) }, wall = (Object.keys(ds) as (keyof typeof ds)[]).sort((a, b) => ds[a] - ds[b])[0];
    l.door = { wall, at: wall === 'n' || wall === 's' ? snap(x, W - 0.8) : snap(z, D - 0.8) }; return;
  }
  const o = target(l, p); if (o) { o.x = snap(x, l.w / 2); o.z = snap(z, l.d / 2); }
}
export const rotate = (deg = 45) => edit((l) => { const o = target(l, get().pick); if (o) o.rot = (((o.rot + deg) % 360) + 360) % 360; });
export function resize(l: Layout, w: number, d: number) {
  l.w = w; l.d = d; for (const o of [...l.tables, ...l.items, l.camera]) { o.x = Math.min(w / 2, Math.max(-w / 2, o.x)); o.z = Math.min(d / 2, Math.max(-d / 2, o.z)); }
  const m = (l.door.wall === 'n' || l.door.wall === 's' ? w : d) / 2 - 0.8; l.door.at = Math.min(m, Math.max(-m, l.door.at));
}
