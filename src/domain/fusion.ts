/* Plusieurs caméras, un seul plan. Chaque caméra suit ses tables ; une table vue par deux caméras ne donne qu'une lecture. */
import type { Reading } from './types';

/** Une lecture ne compte plus après ce délai : caméra masquée ou éteinte. */
export const FRESH = 20_000, SILENT = 45_000;
export interface CameraInfo { id: string; name: string; tables: number[]; ok: boolean }
interface Source { name: string; at: number; told: boolean; reads: Map<number, { at: number; r: Reading }> }
const text = (v: unknown, max: number, def: string) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : def);

export class Fusion {
  private sources = new Map<string, Source>();
  /** Reçoit les lectures d'une caméra, rend celles à donner au service. */
  push(camera: unknown, list: Reading[], now: number): Reading[] {
    const c = (camera ?? {}) as { id?: unknown; name?: unknown; bye?: unknown }, id = text(c.id, 60, 'seule'); if (c.bye) { this.sources.delete(id); return []; }
    let s = this.sources.get(id); if (!s) { for (const [k, x] of this.sources) if (now - x.at > 3_600_000) this.sources.delete(k); if (this.sources.size >= 16) return []; this.sources.set(id, (s = { name: '', at: now, told: false, reads: new Map() })); }
    s.name = text(c.name, 30, 'Caméra'); s.at = now; s.told = false; const out: Reading[] = [];
    for (const r of list.slice(0, 100)) {
      if (!r || !Number.isInteger(r.id)) continue; s.reads.set(r.id, { at: now, r });
      const all = [...this.sources].flatMap(([k, x]) => { const v = x.reads.get(r.id); return v && now - v.at < FRESH ? [{ k, r: v.r }] : []; }).sort((a, b) => (a.k < b.k ? -1 : 1));
      /* Une seule caméra donne le rythme, sinon 15 secondes d'attente deviendraient 7. */
      if (all[0].k === id) out.push(merge(all.map((x) => x.r)));
    }
    return out;
  }
  /** Caméras muettes depuis trop longtemps, annoncées une seule fois. */
  silent(now: number): CameraInfo[] { return [...this.sources].filter(([, s]) => !s.told && now - s.at > SILENT && (s.told = true)).map(([id, s]) => this.info(id, s, now)); }
  list(now: number): CameraInfo[] { return [...this.sources].map(([id, s]) => this.info(id, s, now)); }
  private info(id: string, s: Source, now: number): CameraInfo { return { id, name: s.name, tables: [...s.reads.keys()].sort((a, b) => a - b), ok: now - s.at <= SILENT }; }
}

/** Une caméra peut avoir un client caché, rarement un client en trop : celle qui en voit le plus gagne, si elle est sûre d'elle. */
export function merge(list: Reading[]): Reading {
  const num = (v: unknown, def: number) => (typeof v === 'number' && Number.isFinite(v) ? v : def), conf = (r: Reading) => num(r.confidence, 1), sure = list.filter((r) => conf(r) >= 0.6), pool = sure.length ? sure : list;
  const best = pool.reduce((a, b) => (num(b.guests, 0) > num(a.guests, 0) ? b : a)), plates = pool.flatMap((r) => (r.plates == null ? [] : [num(r.plates, 0)])), left = [...new Set(pool.flatMap((r) => (Array.isArray(r.left) ? r.left : [])))];
  return { id: best.id, guests: num(best.guests, 0), confidence: conf(best), ...(plates.length && { plates: Math.max(...plates) }), ...(left.length && { left }) };
}
