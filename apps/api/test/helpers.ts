import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { createDb, type Db } from '../src/db/client';
import { loadEnv } from '../src/env';
import { runMigrations } from '../src/db/migrate';
import { LogMailer } from '../src/lib/notify';
import { seedDemoTenant } from '../src/db/seed';

export const DATABASE_URL = process.env.DATABASE_URL;

export interface TestCtx {
  app: FastifyInstance;
  db: Db;
  mailer: LogMailer;
  uploadDir: string;
  demoId: string;
}

export async function setup(overrides: Record<string, string> = {}): Promise<TestCtx> {
  if (!DATABASE_URL) throw new Error('DATABASE_URL is required for API tests');
  const db0 = createDb(DATABASE_URL);
  await db0.execute(
    sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`,
  );
  await db0.$client.end();
  await runMigrations(DATABASE_URL);
  const db = createDb(DATABASE_URL);
  const uploadDir = await mkdtemp(path.join(tmpdir(), 'garage-up-'));
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL,
    UPLOAD_DIR: uploadDir,
    PUBLIC_URL: 'https://garaze.test',
    COOKIE_SECURE: 'false',
    ...overrides,
  });
  const mailer = new LogMailer();
  const demoId = await seedDemoTenant(db, ['biuro@stalgar-demo.test']);
  const app = await buildApp({ env, db, mailer, sms: { send: async () => {} } });
  return { app, db, mailer, uploadDir, demoId };
}

export async function teardown(ctx: TestCtx) {
  await ctx.app.close();
  await ctx.db.$client.end();
}
