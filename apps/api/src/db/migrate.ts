import path from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './client';

/** Applies pending SQL migrations (folder: MIGRATIONS_DIR or ./drizzle in the working directory).
 * Run explicitly during deployment, after a backup. */
export async function runMigrations(url: string) {
  const db = createDb(url);
  const folder = process.env.MIGRATIONS_DIR ?? path.resolve(process.cwd(), 'drizzle');
  try {
    await migrate(db, { migrationsFolder: folder });
  } finally {
    await db.$client.end();
  }
}
