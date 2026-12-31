import { eq } from 'drizzle-orm';
import { quoteSettingsSchema, type QuoteSettings, type Theme } from '@garage/shared';
import type { Db } from '../db/client';
import { sessions, tenants, type SessionBrand } from '../db/schema';
import type { SessionUser } from './auth';
import type { TenantRecord } from './tenants';

/** What a demo visitor starts with: a fictional company, so that the first PDF looks complete. */
export const DEMO_SETTINGS: QuoteSettings = quoteSettingsSchema.parse({
  company: {
    name: 'Twoja Firma – demo',
    address: 'ul. Przykładowa 1\n34-600 Limanowa',
    taxId: '000-000-00-00',
    phone: '000 000 100',
    email: 'biuro@example.com',
    website: 'www.example.com',
  },
  contact: { phone: '000 000 100', hours: 'pn.–pt. 8–16' },
  depositPct: 20,
  leadTime: '4–6 tygodni od wpłaty zaliczki',
  terms:
    'Cena obejmuje montaż na przygotowanym, wypoziomowanym podłożu.\nKolory na wydruku mogą nieznacznie różnić się od rzeczywistych.',
  items: [
    { name: 'Transport', unit: 'kpl.', unitPrice: 350 },
    { name: 'Montaż', unit: 'kpl.', unitPrice: 600 },
    { name: 'Przygotowanie podłoża', unit: 'm²', unitPrice: 90 },
  ],
});

/** Logo, accent colour and offer settings in force for this login. */
export async function brandFor(db: Db, t: TenantRecord, u: SessionUser): Promise<SessionBrand> {
  const own = { logo: t.theme.logo, accent: t.theme.accent };
  if (u.role !== 'demo')
    return { ...own, quoteSettings: quoteSettingsSchema.parse(t.quoteSettings ?? {}) };
  const [s] = await db
    .select({ brand: sessions.brand })
    .from(sessions)
    .where(eq(sessions.id, u.sessionId))
    .limit(1);
  if (!s?.brand) return { ...own, quoteSettings: DEMO_SETTINGS };
  return { ...s.brand, quoteSettings: quoteSettingsSchema.parse(s.brand.quoteSettings) };
}

/** Demo logins change only their own session; everyone else sees the producer's settings. */
export async function saveBrand(
  db: Db,
  t: TenantRecord,
  u: SessionUser,
  brand: SessionBrand,
): Promise<void> {
  if (u.role === 'demo') {
    await db.update(sessions).set({ brand }).where(eq(sessions.id, u.sessionId));
    return;
  }
  const theme: Theme = { ...t.theme, logo: brand.logo, accent: brand.accent };
  await db
    .update(tenants)
    .set({ theme, quoteSettings: brand.quoteSettings })
    .where(eq(tenants.id, t.id));
}
