/* Lecture d'une image par YOLOX : préparation des pixels et tri des objets trouvés. Sans DOM ni réseau. */
export interface Box { x1: number; y1: number; x2: number; y2: number }
export interface Det extends Box { c: number; s: number }

export const SIZE = 640;
/** Numéros des classes COCO utiles. */
export const PERSON = 0, TABLE = 60, CHAIR = 56, BENCH = new Set([13, 57]);
/** Bouteille, verres, couverts, bol et nourriture. COCO n'a pas de classe « assiette ». */
export const isDish = (c: number) => c >= 39 && c <= 55;
/** Objets personnels qu'un client peut oublier, avec leur nom dans OBJECTS. Sac à dos, sac à main et valise sont réunis : le modèle hésite entre eux. */
export const THINGS: Record<number, string> = { 24: 'sac', 25: 'parapluie', 26: 'sac', 28: 'sac', 63: 'ordinateur', 67: 'téléphone' };
/* Un sac est petit et souvent mal vu. Seuil bas, car l'alerte demande plusieurs lectures. */
const minScore = (c: number) => (c in THINGS ? (c < 30 ? 0.2 : 0.35) : c === PERSON ? 0.35 : c === TABLE || isDish(c) ? 0.25 : c === CHAIR || BENCH.has(c) ? 0.3 : Infinity);

const area = (b: Box) => (b.x2 - b.x1) * (b.y2 - b.y1);
export const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
export const iou = (a: Box, b: Box) => { const i = overlap(a, b); return i / (area(a) + area(b) - i); };
/** Part de la plus petite boîte couverte par l'autre. */
export const inside = (a: Box, b: Box) => overlap(a, b) / Math.min(area(a), area(b));

/** Pixels RGBA vers l'entrée du modèle : 640 × 640, bleu-vert-rouge, bords gris. */
export function prepare(px: Uint8ClampedArray, w: number, h: number): { input: Float32Array<ArrayBuffer>; scale: number } {
  const scale = Math.min(SIZE / w, SIZE / h), nw = Math.round(w * scale), nh = Math.round(h * scale), n = SIZE * SIZE, input = new Float32Array(3 * n).fill(114);
  for (let y = 0; y < nh; y++) {
    const sy = Math.max(0, Math.min(h - 1, (y + 0.5) / scale - 0.5)), y0 = Math.floor(sy), y1 = Math.min(h - 1, y0 + 1), fy = sy - y0;
    for (let x = 0; x < nw; x++) {
      const sx = Math.max(0, Math.min(w - 1, (x + 0.5) / scale - 0.5)), x0 = Math.floor(sx), x1 = Math.min(w - 1, x0 + 1), fx = sx - x0;
      const a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, d = (y1 * w + x1) * 4;
      for (let k = 0; k < 3; k++) input[(2 - k) * n + y * SIZE + x] = (px[a + k] * (1 - fx) + px[b + k] * fx) * (1 - fy) + (px[c + k] * (1 - fx) + px[d + k] * fx) * fy;
    }
  }
  return { input, scale };
}

/** Sortie du modèle vers des boîtes en pixels de l'image, sans doublons. */
/** Sous ce seuil, une personne ne compte que si on la suivait déjà : souvent quelqu'un à moitié caché. */
const WEAK = 0.12;
export function decode(out: Float32Array, scale: number, weak = false): Det[] {
  const all: Det[] = []; let p = 0;
  for (const step of [8, 16, 32]) for (let y = 0; y < SIZE / step; y++) for (let x = 0; x < SIZE / step; x++, p += 85) {
    if (out[p + 4] < 0.1) continue;
    let c = 0; for (let k = 1; k < 80; k++) if (out[p + 5 + k] > out[p + 5 + c]) c = k;
    const s = out[p + 4] * out[p + 5 + c]; if (weak ? c !== PERSON || s < WEAK || s >= minScore(c) : s < minScore(c)) continue;
    const cx = ((out[p] + x) * step) / scale, cy = ((out[p + 1] + y) * step) / scale, w = (Math.exp(out[p + 2]) * step) / scale, h = (Math.exp(out[p + 3]) * step) / scale;
    all.push({ c, s, x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2 });
  }
  const keep: Det[] = [];
  for (const d of all.sort((a, b) => b.s - a.s)) if (!keep.some((k) => (k.c === d.c || (isDish(k.c) && isDish(d.c))) && iou(k, d) > 0.5)) keep.push(d);
  return keep;
}
