/* Suit chaque personne d'une image à l'autre et estime son rôle. Aucun visage, aucune identité : seulement des boîtes et la couleur des vêtements. */
import { nearest } from './room';
import { PERSON, iou, type Box, type Det } from './vision';

/** Couleurs du buste : 12 teintes, puis 4 niveaux de gris. La somme vaut 1. */
export type Outfit = number[];
export interface Person extends Box { id: number; s: number; outfit: Outfit | null }
/** Une image analysée. */
export interface Look { dets: Det[]; people: Person[] }
/** `sure` : un humain l'a dit, ou la tenue est celle qu'il a montrée. Sinon, c'est une estimation. */
export interface Role { kind: 'client' | 'serveur' | 'debout'; sure: boolean }

export function outfitOf(px: Uint8ClampedArray, w: number, h: number, b: Box): Outfit | null {
  const bw = b.x2 - b.x1, bh = b.y2 - b.y1, x1 = Math.max(0, Math.round(b.x1 + bw * 0.28)), x2 = Math.min(w, Math.round(b.x2 - bw * 0.28)), y1 = Math.max(0, Math.round(b.y1 + bh * 0.25)), y2 = Math.min(h, Math.round(b.y1 + bh * 0.55));
  if (x2 - x1 < 4 || y2 - y1 < 4) return null;
  const out: Outfit = new Array(16).fill(0), step = Math.max(1, Math.floor(Math.min(x2 - x1, y2 - y1) / 24)); let n = 0;
  for (let y = y1; y < y2; y += step) for (let x = x1; x < x2; x += step) {
    const i = (y * w + x) * 4, r = px[i], g = px[i + 1], l = px[i + 2], max = Math.max(r, g, l), d = max - Math.min(r, g, l), sat = max ? d / max : 0; n++;
    if (sat < 0.25 || max < 45) { out[12 + Math.min(3, max >> 6)]++; continue; }
    const hue = (max === r ? ((g - l) / d + 6) % 6 : max === g ? (l - r) / d + 2 : (r - g) / d + 4) * 2, a = Math.floor(hue), f = hue - a; out[a % 12] += 1 - f; out[(a + 1) % 12] += f;
  }
  return out.map((v) => v / n);
}
/** 1 : mêmes couleurs. 0 : rien en commun. */
export const alike = (a: Outfit, b: Outfit) => a.reduce((s, v, i) => s + Math.min(v, b[i]), 0);
export const SAME = 0.72;

/** Donne le même numéro à une personne tant qu'elle reste visible. */
export class Tracker {
  private live: (Person & { age: number })[] = [];
  private next = 1;
  push(dets: Det[], outfit: (b: Box) => Outfit | null): Look {
    const seen = dets.filter((d) => d.c === PERSON).filter((d, i, all) => !all.some((o, j) => j < i && iou(o, d) > 0.6)).map((d): Person => ({ id: 0, s: d.s, x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, outfit: outfit(d) })), pairs: [number, Person, Person][] = [];
    for (const p of seen) for (const q of this.live) {
      const h = Math.max(p.y2 - p.y1, q.y2 - q.y1), gap = Math.hypot((p.x1 + p.x2 - q.x1 - q.x2) / 2, p.y1 - q.y1) / h, o = iou(p, q), same = p.outfit && q.outfit ? alike(p.outfit, q.outfit) : 0.5;
      if (o > 0.25 || (gap < 0.7 && same > 0.55)) pairs.push([o + 0.6 * same - gap, p, q]);
    }
    const taken = new Set<Person>();
    for (const [, p, q] of pairs.sort((a, b) => b[0] - a[0])) { if (p.id || taken.has(q)) continue; p.id = q.id; taken.add(q); if (q.outfit) p.outfit = p.outfit ? q.outfit.map((v, i) => v * 0.7 + p.outfit![i] * 0.3) : q.outfit; }
    for (const p of seen) p.id ||= this.next++;
    this.live = [...seen.map((p) => ({ ...p, age: 0 })), ...this.live.filter((q) => !taken.has(q) && ++q.age <= 3)];
    return { dets, people: seen };
  }
}

/** Personnes entre deux images analysées, pour que les cadres suivent la vidéo sans à-coups. */
export function between(a: Look | undefined, b: Look | undefined, k: number): Person[] {
  const m = (x: number, y: number) => x + (y - x) * k;
  return [...(a?.people ?? []).flatMap((p) => { const q = b?.people.find((x) => x.id === p.id); return q ? [{ ...p, x1: m(p.x1, q.x1), y1: m(p.y1, q.y1), x2: m(p.x2, q.x2), y2: m(p.y2, q.y2) }] : k < 0.5 || !b ? [p] : []; }), ...(k < 0.5 ? [] : (b?.people ?? []).filter((q) => !a?.people.some((p) => p.id === q.id)))];
}

/** Retient ce que fait chaque personne, et en déduit son rôle. */
export class Roles {
  private told = new Map<number, 'client' | 'serveur'>();
  private uniforms: { from: number; outfit: Outfit }[] = [];
  private past = new Map<number, { n: number; at: number; serving: number; up: number }>();
  /** Un humain montre un serveur : sa tenue servira à reconnaître les autres. */
  tell(p: Person, kind: 'client' | 'serveur' | null) {
    this.uniforms = this.uniforms.filter((u) => u.from !== p.id); if (kind) this.told.set(p.id, kind); else this.told.delete(p.id);
    if (kind === 'serveur' && p.outfit) this.uniforms.push({ from: p.id, outfit: p.outfit });
  }
  get taught() { return this.uniforms.length; }
  /** Table de chaque personne (-1 : aucune), après avoir mis à jour ce qu'on sait d'elle. */
  watch(people: Person[], zones: Box[]): number[] {
    const at = people.map((p) => nearest(p, zones, true));
    people.forEach((p, i) => {
      const r = this.past.get(p.id) ?? { n: 0, at: 0, serving: 0, up: 0 }, h = p.y2 - p.y1, mates = at[i] < 0 ? [] : people.filter((q, j) => j !== i && at[j] === at[i]);
      /* Debout près d'une table où d'autres sont assis : plus grand que tous, et la tête nettement au-dessus. Être assis au fond ne suffit pas. */
      const over = mates.length > 0 && mates.every((q) => p.y1 < q.y1 && h > 1.3 * (q.y2 - q.y1)) && mates.some((q) => q.y1 - p.y1 > 0.28 * h && q.y2 - q.y1 > 0.3 * h);
      r.n++; if (at[i] >= 0) r.at++; if (over) r.serving++; if (h > 2 * (p.x2 - p.x1)) r.up++; this.past.set(p.id, r);
    });
    return at;
  }
  of(p: Person): Role {
    const told = this.told.get(p.id); if (told) return { kind: told, sure: true };
    if (p.outfit && this.uniforms.some((u) => alike(u.outfit, p.outfit!) > SAME)) return { kind: 'serveur', sure: true };
    const r = this.past.get(p.id); if (!r) return { kind: 'debout', sure: false };
    if (r.n > 2 && r.serving / r.n > 0.5) return { kind: 'serveur', sure: false };
    return { kind: r.at / r.n > 0.5 ? 'client' : 'debout', sure: false };
  }
}
