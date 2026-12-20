// Builds dist/embed.js (IIFE, minified). Budget: < 5 KB.
import { build } from 'esbuild';
import { statSync } from 'node:fs';

await build({
  entryPoints: ['src/embed.ts'],
  outfile: 'dist/embed.js',
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
});
const size = statSync('dist/embed.js').size;
console.log(`embed.js: ${size} B`);
if (size > 5 * 1024) {
  console.error('embed.js przekracza 5 KB');
  process.exit(1);
}
