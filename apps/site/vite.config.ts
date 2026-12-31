import { defineConfig } from 'vite';

// Page for companies, served by the API at /dla-firm with the owner's settings filled in.
export default defineConfig({
  base: '/dla-firm/',
  build: { target: 'es2020', sourcemap: false },
  server: { port: 5176, proxy: { '/api': 'http://127.0.0.1:8710' } },
});
