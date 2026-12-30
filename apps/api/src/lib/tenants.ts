import { eq } from 'drizzle-orm';
import {
  catalogSchema,
  priceListSchema,
  type Catalog,
  type PriceList,
  type PublicTenant,
  type QuoteSettings,
} from '@garage/shared';
import type { Db } from '../db/client';
import { catalogs, priceLists, tenants } from '../db/schema';

export interface TenantRecord {
  id: string;
  slug: string;
  name: string;
  active: boolean;
  theme: PublicTenant['theme'];
  defaults: PublicTenant['defaults'];
  allowedOrigins: string[];
  notifyEmails: string[];
  inquiryPrefix: string;
  retentionMonths: number;
  quoteSettings: QuoteSettings | null;
  catalog: Catalog;
}

export async function findTenantBySlug(db: Db, slug: string): Promise<TenantRecord | null> {
  const rows = await db
    .select({ t: tenants, catalog: catalogs.data })
    .from(tenants)
    .innerJoin(catalogs, eq(catalogs.tenantId, tenants.id))
    .where(eq(tenants.slug, slug))
    .limit(1);
  const r = rows[0];
  if (!r) return null;
  return { ...r.t, catalog: catalogSchema.parse(r.catalog) };
}

export async function findTenantById(db: Db, id: string): Promise<TenantRecord | null> {
  const rows = await db
    .select({ t: tenants, catalog: catalogs.data })
    .from(tenants)
    .innerJoin(catalogs, eq(catalogs.tenantId, tenants.id))
    .where(eq(tenants.id, id))
    .limit(1);
  const r = rows[0];
  if (!r) return null;
  return { ...r.t, catalog: catalogSchema.parse(r.catalog) };
}

export async function priceListFor(
  db: Pick<Db, 'select'>,
  tenantId: string,
): Promise<PriceList | null> {
  const rows = await db
    .select({ data: priceLists.data })
    .from(priceLists)
    .where(eq(priceLists.tenantId, tenantId))
    .limit(1);
  return rows[0] ? priceListSchema.parse(rows[0].data) : null;
}

export function toPublicTenant(t: TenantRecord): PublicTenant {
  return {
    slug: t.slug,
    contact: t.quoteSettings?.contact ?? { phone: '', hours: '' },
    theme: t.theme,
    catalog: t.catalog,
    defaults: t.defaults,
  };
}
