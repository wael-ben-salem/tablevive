/* Contour des tables avec MobileSAM, à part du détecteur pour ne pas le retarder. Les images restent dans cet onglet. */
import * as ort from 'onnxruntime-web/wasm';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { topOf, type Top } from './top';
import type { Box } from './vision';

ort.env.wasm.wasmPaths = { mjs: new URL(mjs, self.location.href).href, wasm: new URL(wasm, self.location.href).href };
ort.env.wasm.numThreads = 1;
/* Taille attendue par le modèle. Une autre taille décale les contours. */
const W = 1024, H = 684;
const load = async (name: string) => { const r = await fetch(new URL('/models/' + name, self.location.origin)); if (!r.ok || r.headers.get('content-type')?.includes('text/html')) throw new Error(name + ' absent'); return ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer())); };
const models = Promise.all([load('sam_image.onnx'), load('sam_contour.onnx')]);
const f32 = (v: number[], dims: number[]) => new ort.Tensor('float32', new Float32Array(v), dims);
models.catch((e: Error) => postMessage({ error: e.message }));
export interface Ask { px: ImageBitmap; w: number; h: number; zones: { id: number; box: Box }[] }
onmessage = async (e: MessageEvent<Ask>) => {
  const { px, w, h, zones } = e.data, tops: { id: number; top: Top }[] = [];
  try {
    const [image, contour] = await models, s = Math.min(W / w, H / h), g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(px, 0, 0, w * s, h * s); px.close();
    const d = g.getImageData(0, 0, W, H).data, input = new Float32Array(W * H * 3); for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) input[i * 3 + c] = d[i * 4 + c];
    const seen = (await image.run({ [image.inputNames[0]]: new ort.Tensor('float32', input, [H, W, 3]) }))[image.outputNames[0]], none = f32(Array(65536).fill(0), [1, 1, 256, 256]);
    for (const { id, box: b } of zones) {
      let round: Top | null = null, flat: Top | null = null, votes = 0; const bw = b.x2 - b.x1, bh = b.y2 - b.y1, edge = [b.x1, b.y1, b.x2, b.y2], all = [...edge, b.x1, b.y1, b.x2, b.y1 + 0.55 * bh];
      /* Trois questions : toute la table, sa moitié haute, puis un point posé sur le plateau. */
      for (const [pts, labels] of [[edge, [2, 3]], [all.slice(4), [2, 3]], [[b.x1 + bw / 2, b.y1 + 0.35 * bh, ...edge], [1, 2, 3]]]) {
        const o = await contour.run({ image_embeddings: seen, point_coords: f32(pts.map((v) => v * s), [1, labels.length, 2]), point_labels: f32(labels, [1, labels.length]), mask_input: none, has_mask_input: f32([0], [1]), orig_im_size: f32([H, W], [2]) });
        const m = o.masks.data as Float32Array, top = topOf((x, y) => m[Math.floor((y + 0.5) * s) * W + Math.floor((x + 0.5) * s)] > 0, b, w, h, (o.iou_predictions.data as Float32Array)[0]); if (!top) continue;
        votes += top.round ? 1 : -1; if (top.round) { if (!round || top.score > round.score) round = top; } else if (!flat || top.score > flat.score) flat = top;
      }
      /* La majorité des réponses décide si la table est ronde. */
      const best = (votes > 0 ? round : flat) as Top | null; if (best && best.score > 0.5) tops.push({ id, top: best });
    }
    postMessage({ tops });
  } catch (x) { postMessage({ error: (x as Error).message }); }
};
