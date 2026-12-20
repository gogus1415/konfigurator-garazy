import { createDb } from './db/client';
import { seedDemoTenant, upsertUser } from './db/seed';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Brak DATABASE_URL.');
  process.exit(1);
}
const db = createDb(url);
const notify = (process.env.DEMO_NOTIFY_EMAILS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const tenantId = await seedDemoTenant(db, notify);
console.log('Tenant demo gotowy.');
const email = process.env.SEED_DEMO_EMAIL;
const password = process.env.SEED_DEMO_PASSWORD;
if (email && password) {
  await upsertUser(db, { email, password, tenantId, role: 'producer', name: 'Demo' });
  console.log(`Użytkownik panelu demo: ${email}`);
} else {
  console.log('Pominięto konto panelu demo (ustaw SEED_DEMO_EMAIL i SEED_DEMO_PASSWORD).');
}
await db.$client.end();
