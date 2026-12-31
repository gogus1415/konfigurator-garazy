import { eq } from 'drizzle-orm';
import { hash } from 'argon2';
import { priceListSchema, publicTenantSchema } from '@garage/shared';
import demo from '@garage/shared/tenants/demo.json';
import demoPrices from '@garage/shared/tenants/demo-prices.json';
import type { Db } from './client';
import { catalogs, priceLists, tenants, users, type UserRole } from './schema';

/** Creates or refreshes the fictional `demo` tenant (brand "Twoja Firma – demo"). */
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
    role: UserRole;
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
