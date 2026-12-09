import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:https` uses --mode https → self-signed certificate for LAN testing.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'https' ? [basicSsl()] : [],
  server: { port: 5173, strictPort: true },
  build: { target: 'es2022', assetsInlineLimit: 0 },
  // the vision worker is an ES module (MediaPipe's module build is loaded with import())
  worker: { format: 'es' },
}));
