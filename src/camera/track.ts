/* Suit chaque personne d'une image à l'autre et estime son rôle. Aucun visage, aucune identité : seulement des boîtes et la couleur des vêtements. */
import { nearest, type Fenced } from './room';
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

/** Donne le même numéro à une personne tant qu'elle reste visible, et la retrouve si elle était cachée moins de 8 secondes.
 *  Même principe que ByteTrack : on prévoit le déplacement, puis une détection faible peut prolonger un suivi, jamais en créer un. */
export class Tracker {
  private live: (Person & { age: number; vx: number; vy: number })[] = [];
  private next = 1;
  private keep: number;
  constructor(step = 0.5) { this.keep = Math.ceil(8 / step); }
  push(dets: Det[], outfit: (b: Box) => Outfit | null, weak: Det[] = []): Look {
    const person = (d: Det): Person => ({ id: 0, s: d.s, x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, outfit: outfit(d) }), seen = dets.filter((d) => d.c === PERSON).filter((d, i, all) => !all.some((o, j) => j < i && iou(o, d) > 0.6)).map(person), taken = new Map<Person, (typeof this.live)[0]>();
    const ahead = (q: (typeof this.live)[0]): Box => { const n = Math.min(3, q.age + 1); return { x1: q.x1 + q.vx * n, y1: q.y1 + q.vy * n, x2: q.x2 + q.vx * n, y2: q.y2 + q.vy * n }; };
    const match = (list: Person[], ok: (o: number, gap: number, same: number, age: number) => boolean) => {
      const pairs: [number, Person, (typeof this.live)[0]][] = [], used = new Set(taken.values());
      for (const p of list) for (const q of this.live) {
        if (used.has(q)) continue; const a = ahead(q), h = Math.max(p.y2 - p.y1, q.y2 - q.y1), far = (b: Box) => Math.hypot((p.x1 + p.x2 - b.x1 - b.x2) / 2, p.y1 - b.y1) / h, gap = Math.min(far(q), far(a)), o = Math.max(iou(p, q), iou(p, a)), same = p.outfit && q.outfit ? alike(p.outfit, q.outfit) : 0.5;
        if (ok(o, gap, same, q.age)) pairs.push([o + 0.6 * same - gap - 0.02 * q.age, p, q]);
      }
      for (const [, p, q] of pairs.sort((a, b) => b[0] - a[0])) { if (p.id || used.has(q)) continue; p.id = q.id; used.add(q); taken.set(p, q); if (q.outfit) p.outfit = p.outfit ? q.outfit.map((v, i) => v * 0.7 + p.outfit![i] * 0.3) : q.outfit; }
    };
    match(seen, (o, gap, same, age) => (age <= 3 ? o > 0.25 || (gap < 0.7 && same > 0.55) : same > 0.65 && (o > 0.3 || gap < 0.8)));
    const faint = weak.filter((d) => !seen.some((p) => iou(p, d) > 0.4)).map(person); match(faint, (o, _gap, same) => o > 0.4 && same > 0.5); seen.push(...faint.filter((p) => p.id));
    for (const p of seen) p.id ||= this.next++;
    const old = new Set(taken.values());
    this.live = [...seen.map((p) => { const q = taken.get(p), n = q ? q.age + 1 : 1; return { ...p, age: 0, vx: q ? 0.5 * q.vx + (0.5 * (p.x1 + p.x2 - q.x1 - q.x2)) / 2 / n : 0, vy: q ? 0.5 * q.vy + (0.5 * (p.y1 - q.y1)) / n : 0 }; }), ...this.live.filter((q) => !old.has(q) && ++q.age <= this.keep)];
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
  /** Revoit toute la vidéo avec ce qu'on sait maintenant : une correction vaut aussi pour le passé. */
  replay(frames: Look[], zones: Fenced[]): { roles: Roles; at: number[][] } { const roles = new Roles(); roles.told = this.told; roles.uniforms = this.uniforms; return { at: frames.map((f) => roles.watch(f.people, zones)), roles }; }
  /** Table de chaque personne (-1 : aucune), après avoir mis à jour ce qu'on sait d'elle. */
  watch(people: Person[], zones: Fenced[]): number[] {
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
