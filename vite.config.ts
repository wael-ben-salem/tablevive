import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

/* `--mode page` produit un seul fichier HTML, pour héberger la démonstration sans serveur. */
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'page' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'page' ? 'dist-page' : 'dist', chunkSizeWarningLimit: 1600 },
  server: { host: true, proxy: { '/api': 'http://localhost:8787', '/ws': { target: 'ws://localhost:8787', ws: true } } },
}));
