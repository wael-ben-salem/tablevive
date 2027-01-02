/* Analyse hors du fil principal. Les images restent dans cet onglet. */
import * as ort from 'onnxruntime-web/wasm';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { SIZE, decode, prepare } from './vision';

const send = (m: object) => postMessage(m);
ort.env.wasm.wasmPaths = { mjs: new URL(mjs, self.location.href).href, wasm: new URL(wasm, self.location.href).href };
/* Plusieurs cœurs seulement si le serveur a isolé la page (voir server/index.ts). */
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency - 1)) : 1;
async function load() {
  const r = await fetch(new URL('/models/yolox_m.onnx', self.location.origin));
  if (!r.ok || r.headers.get('content-type')?.includes('text/html')) throw new Error('Modèle absent. Lancez « npm run camera:model », puis « npm run build ».');
  return ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()));
}
const ready = load();
ready.then(() => send({ type: 'ready' }), (e: Error) => send({ type: 'error', text: e.message }));
onmessage = async (e: MessageEvent<{ run: number; px: ArrayBuffer; w: number; h: number }>) => {
  const { run, px, w, h } = e.data, t = performance.now();
  try {
    const s = await ready, { input, scale } = prepare(new Uint8ClampedArray(px), w, h);
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) });
    send({ type: 'dets', run, ms: performance.now() - t, dets: decode(out[s.outputNames[0]].data as Float32Array, scale) });
  } catch (x) { send({ type: 'error', text: (x as Error).message }); }
};
