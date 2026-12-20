import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/panel/',
  plugins: [react()],
  build: { target: 'es2020', sourcemap: false, chunkSizeWarningLimit: 900 },
  server: {
    port: 5175,
    proxy: { '/api': 'http://127.0.0.1:8710' },
  },
});
