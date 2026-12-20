import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `pages` mode builds the static demo for GitHub Pages (no API, inquiries stay local).
export default defineConfig(({ mode }) => ({
  base: mode === 'pages' ? (process.env.PAGES_BASE ?? '/konfigurator-garazy/') : '/',
  plugins: [react()],
  define: {
    __STATIC_DEMO__: JSON.stringify(mode === 'pages' || process.env.STATIC_DEMO === '1'),
  },
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    reportCompressedSize: true,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8710',
    },
  },
}));
