// Bundles the API (and workspace packages) into dist/ for the Docker image.
// Native and large runtime dependencies stay external and are installed in the image.
import { cp } from 'node:fs/promises';
import { build } from 'esbuild';

await build({
  entryPoints: ['src/server.ts', 'src/migrate.ts', 'src/seed.ts', 'src/cli.ts'],
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  packages: 'bundle',
  external: [
    'argon2',
    'sharp',
    'pg',
    'pg-native',
    'nodemailer',
    'pdfkit',
    'fastify',
    '@fastify/*',
    'drizzle-orm',
  ],
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
  logLevel: 'info',
});

// Fonts embedded in the PDF offers (see src/lib/quote-pdf.ts).
await cp('assets/fonts', 'dist/fonts', { recursive: true });
