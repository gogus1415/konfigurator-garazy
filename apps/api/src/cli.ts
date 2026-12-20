import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { createDb } from './db/client';
import { tenants } from './db/schema';
import { upsertUser } from './seed';

const USAGE = `Użycie:
  node dist/cli.js create-admin <email>             (hasło z env NEW_PASSWORD)
  node dist/cli.js create-user <tenant> <email>     (hasło z env NEW_PASSWORD)`;

export async function main(argv: string[]) {
  const [cmd, a, b] = argv;
  const url = process.env.DATABASE_URL;
  const password = process.env.NEW_PASSWORD;
  if (!url || !cmd) {
    console.error(url ? USAGE : 'Brak DATABASE_URL.');
    return 1;
  }
  if (!password || password.length < 12) {
    console.error('Ustaw NEW_PASSWORD (min. 12 znaków). Hasło nie jest przyjmowane jako argument.');
    return 1;
  }
  const db = createDb(url);
  try {
    if (cmd === 'create-admin' && a) {
      await upsertUser(db, { email: a, password, tenantId: null, role: 'admin' });
      console.log(`Administrator ${a} gotowy.`);
      return 0;
    }
    if (cmd === 'create-user' && a && b) {
      const [t] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, a));
      if (!t) {
        console.error(`Nie ma tenanta ${a}.`);
        return 1;
      }
      await upsertUser(db, { email: b, password, tenantId: t.id, role: 'producer' });
      console.log(`Użytkownik ${b} (${a}) gotowy.`);
      return 0;
    }
    console.error(USAGE);
    return 1;
  } finally {
    await db.$client.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  process.exit(await main(process.argv.slice(2)));
}
