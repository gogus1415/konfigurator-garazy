import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './db/client';

/** Applies pending SQL migrations from ./drizzle. Run explicitly during deployment. */
export async function runMigrations(url: string) {
  const db = createDb(url);
  const here = path.dirname(fileURLToPath(import.meta.url));
  const folder = process.env.MIGRATIONS_DIR ?? path.resolve(here, '../drizzle');
  try {
    await migrate(db, { migrationsFolder: folder });
  } finally {
    await db.$client.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Brak DATABASE_URL – migracje nie zostały uruchomione.');
    process.exit(1);
  }
  await runMigrations(url);
  console.log('Migracje zakończone.');
}
