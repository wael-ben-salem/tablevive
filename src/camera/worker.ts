/* Analyse hors du fil principal. Les images restent dans cet onglet. */
import * as ort from 'onnxruntime-web/wasm';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import gpuMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import gpuWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import { SIZE, decode, iou, prepare, type Det } from './vision';

const send = (m: object) => postMessage(m);
ort.env.wasm.wasmPaths = { mjs: new URL(mjs, self.location.href).href, wasm: new URL(wasm, self.location.href).href };
/* Plusieurs cœurs seulement si le serveur a isolé la page (voir server/index.ts). */
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency - 1)) : 1;
async function load() {
  const r = await fetch(new URL('/models/yolox_m.onnx', self.location.origin));
  if (!r.ok || r.headers.get('content-type')?.includes('text/html')) throw new Error('Modèle absent. Lancez « npm run camera:model », puis « npm run build ».');
  const bytes = new Uint8Array(await r.arrayBuffer()), cpu = await ort.InferenceSession.create(bytes); void startGpu(bytes); return cpu;
}
type Run = (input: Float32Array<ArrayBuffer>) => Promise<Float32Array>;
let gpu: Run | null = null, tried: Run | null = null;
/* La carte graphique est bien plus rapide. Elle n'est utilisée qu'après avoir donné le même résultat que le processeur. */
async function startGpu(bytes: Uint8Array) {
  try {
    const a = await (navigator as unknown as { gpu?: { requestAdapter(o: object): Promise<{ info?: { isFallbackAdapter?: boolean } } | null> } }).gpu?.requestAdapter({ powerPreference: 'high-performance' }); if (!a || a.info?.isFallbackAdapter) return;
    const o = await import('onnxruntime-web/webgpu'); o.env.wasm.wasmPaths = { mjs: new URL(gpuMjs, self.location.href).href, wasm: new URL(gpuWasm, self.location.href).href }; o.env.wasm.numThreads = 1;
    const s = await o.InferenceSession.create(bytes, { executionProviders: ['webgpu'] });
    tried = async (input) => (await s.run({ [s.inputNames[0]]: new o.Tensor('float32', input, [1, 3, SIZE, SIZE]) }))[s.outputNames[0]].data as Float32Array;
  } catch (e) { console.info('Carte graphique non utilisée :', (e as Error).message); }
}
/** Essai à part, sans faire attendre l'analyse : même résultat, et plus vite que le processeur. */
async function check(g: Run, input: Float32Array<ArrayBuffer>, scale: number, dets: Det[], cpu: number) {
  try { const same = agree(dets, decode(await g(input), scale)), t = performance.now(); if (!same) return console.info('Carte graphique non utilisée : résultat différent du processeur.'); await g(input); const ms = performance.now() - t; if (ms < cpu) gpu = g; else console.info('Carte graphique non utilisée : plus lente que le processeur.'); } catch (e) { console.info('Carte graphique non utilisée :', (e as Error).message); }
}
const agree = (a: Det[], b: Det[]) => { const sure = a.filter((d) => d.s > 0.5); return sure.length > 0 && sure.every((d) => b.some((e) => e.c === d.c && iou(d, e) > 0.8)); };
const ready = load();
ready.then(() => send({ type: 'ready' }), (e: Error) => send({ type: 'error', text: e.message }));
onmessage = async (e: MessageEvent<{ run: number; px: ArrayBuffer; w: number; h: number }>) => {
  const { run, px, w, h } = e.data, t = performance.now();
  try {
    const s = await ready, { input, scale } = prepare(new Uint8ClampedArray(px), w, h);
    const done = (raw: Float32Array, dets = decode(raw, scale)) => send({ type: 'dets', run, ms: performance.now() - t, dets, weak: decode(raw, scale, true), gpu: !!gpu });
    if (gpu) { try { return done(await gpu(input)); } catch { gpu = null; } }
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', input.slice(), [1, 3, SIZE, SIZE]) }), raw = out[s.outputNames[0]].data as Float32Array, dets = decode(raw, scale);
    const spent = performance.now() - t; done(raw, dets); if (tried && dets.some((d) => d.s > 0.6)) { const g = tried; tried = null; void check(g, input, scale, dets, spent); }
  } catch (x) { send({ type: 'error', text: (x as Error).message }); }
};
