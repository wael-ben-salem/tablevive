import { defaultClientConditions, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

/* `--mode page` produit un seul fichier HTML, pour héberger la démonstration sans serveur. */
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'page' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'page' ? 'dist-page' : 'dist', chunkSizeWarningLimit: 1600, ...(mode !== 'page' && { rolldownOptions: { input: ['index.html', 'camera.html'] } }) },
  /* Le modèle de détection (101 Mo) n'a pas sa place dans la démonstration en un fichier. */
  publicDir: mode === 'page' ? false : 'public',
  /* Le moteur de calcul lance ses fils depuis son propre fichier : il ne doit pas être fondu dans notre worker. */
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions] }, optimizeDeps: { exclude: ['onnxruntime-web'] },
  worker: { format: 'es' },
  /* Mêmes en-têtes que le serveur : l'analyse vidéo peut utiliser plusieurs cœurs. */
  server: { host: true, headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' }, proxy: { '/api': 'http://localhost:8787', '/ws': { target: 'ws://localhost:8787', ws: true } } },
}));
