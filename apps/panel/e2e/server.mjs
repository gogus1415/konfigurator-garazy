// Full-stack e2e server: built API serving the built configurator, panel and embed.js,
// on a fresh database (DATABASE_URL, the schema is reset). Used by playwright.config.ts.
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, symlinkSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const api = path.join(root, 'apps/api');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');

const statics = mkdtempSync(path.join(tmpdir(), 'garage-e2e-'));
symlinkSync(path.join(root, 'apps/configurator/dist'), path.join(statics, 'configurator'));
symlinkSync(path.join(root, 'apps/panel/dist'), path.join(statics, 'panel'));
symlinkSync(path.join(root, 'apps/site/dist'), path.join(statics, 'site'));
copyFileSync(path.join(root, 'packages/embed/dist/embed.js'), path.join(statics, 'embed.js'));
const uploads = path.join(statics, 'uploads');
mkdirSync(uploads);

const env = {
  ...process.env,
  NODE_ENV: 'production',
  PORT: '8790',
  HOST: '127.0.0.1',
  STATIC_DIR: statics,
  UPLOAD_DIR: uploads,
  PUBLIC_URL: 'http://127.0.0.1:8790',
  COOKIE_SECURE: 'false',
  INQUIRY_RATE_LIMIT: '100',
  // The whole suite signs in from one address more often than a person would.
  LOGIN_RATE_LIMIT: '100',
};
const run = (file, args = [], extra = {}) =>
  execFileSync('node', [path.join(api, 'dist', file), ...args], {
    cwd: api,
    env: { ...env, ...extra },
    stdio: 'inherit',
  });

execFileSync(
  'psql',
  [
    url,
    '-qc',
    'drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;',
  ],
  { stdio: 'inherit' },
);
run('migrate.js');
run('seed.js', [], { DEMO_NOTIFY_EMAILS: 'biuro@twoja-firma.test' });
run('cli.js', ['create-user', 'demo', 'panel@twoja-firma.test'], {
  NEW_PASSWORD: 'e2e-haslo-panelu-123',
});
run('cli.js', ['create-demo', 'demo', 'pokaz@twoja-firma.test'], {
  NEW_PASSWORD: 'e2e-haslo-demo-12345',
});

const server = spawn('node', [path.join(api, 'dist/server.js')], {
  cwd: api,
  env,
  stdio: 'inherit',
});
const stop = () => server.kill('SIGTERM');
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
server.on('exit', (code) => process.exit(code ?? 0));
