import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { pwaPlugin } from './scripts/pwa-plugin.mjs';

// `npm run dev:https` uses --mode https → self-signed certificate for LAN testing.
// pwaPlugin writes dist/sw.js (offline cache list) after a build.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [pwaPlugin(), ...(mode === 'https' ? [basicSsl()] : [])],
  server: { port: 5173, strictPort: true },
  build: { target: 'es2022', assetsInlineLimit: 0 },
  // the vision worker is an ES module (MediaPipe's module build is loaded with import())
  worker: { format: 'es' },
}));
