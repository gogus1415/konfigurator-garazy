import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { hash } from 'argon2';
import { priceListSchema, publicTenantSchema } from '@garage/shared';
import demo from '@garage/shared/tenants/demo.json';
import demoPrices from '@garage/shared/tenants/demo-prices.json';
import { createDb, type Db } from './db/client';
import { catalogs, priceLists, tenants, users } from './db/schema';

/** Creates or refreshes the fictional `demo` tenant (brand "Stalgar – demo"). */
export async function seedDemoTenant(db: Db, notifyEmails: string[] = []): Promise<string> {
  const pub = publicTenantSchema.parse(demo);
  const prices = priceListSchema.parse(demoPrices);
  const [t] = await db
    .insert(tenants)
    .values({
      slug: pub.slug,
      name: pub.theme.brandName,
      theme: pub.theme,
      defaults: pub.defaults,
      inquiryPrefix: 'SD',
      notifyEmails,
    })
    .onConflictDoUpdate({
      target: tenants.slug,
      set: { theme: pub.theme, defaults: pub.defaults, name: pub.theme.brandName },
    })
    .returning({ id: tenants.id });
  const id = t!.id;
  await db
    .insert(catalogs)
    .values({ tenantId: id, data: pub.catalog })
    .onConflictDoUpdate({
      target: catalogs.tenantId,
      set: { data: pub.catalog, updatedAt: new Date() },
    });
  await db.insert(priceLists).values({ tenantId: id, data: prices }).onConflictDoNothing();
  return id;
}

export async function upsertUser(
  db: Db,
  opts: {
    email: string;
    password: string;
    tenantId: string | null;
    role: 'producer' | 'admin';
    name?: string;
  },
) {
  const passwordHash = await hash(opts.password);
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, opts.email.toLowerCase()))
    .limit(1);
  if (existing[0]) {
    await db.update(users).set({ passwordHash }).where(eq(users.id, existing[0].id));
    return existing[0].id;
  }
  const [u] = await db
    .insert(users)
    .values({
      email: opts.email.toLowerCase(),
      passwordHash,
      tenantId: opts.tenantId,
      role: opts.role,
      name: opts.name ?? '',
    })
    .returning({ id: users.id });
  return u!.id;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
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
}
