import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { and, desc, eq, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm';
import sharp from 'sharp';
import { applyAdjustments, price, quoteLinesFromPrice } from '@garage/pricing';
import {
  quoteDataSchema,
  quoteTotals,
  type GarageConfig,
  type InquiryStatus,
  type Lang,
  type QuoteData,
  type QuoteLine,
  type QuoteSettings,
  type QuoteStatus,
} from '@garage/shared';
import type { AppDeps } from '../app';
import type { Db } from '../db/client';
import { files, inquiries, inquiryEvents, quoteEvents, quotes, type FileKind } from '../db/schema';
import type { SessionUser } from './auth';
import { brandFor } from './brand';
import { customerFor, type CustomerContact, type Tx } from './customers';
import { logoBytes } from './logo';
import { renderQuotePdf, warsawDate } from './quote-pdf';
import { priceListFor, type TenantRecord } from './tenants';

export type QuoteRow = typeof quotes.$inferSelect;

const addDays = (isoDate: string, days: number) =>
  new Date(Date.parse(`${isoDate}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Fields of a new offer that come from the producer's settings. */
function fromSettings(s: QuoteSettings) {
  const issueDate = warsawDate(new Date());
  return {
    issueDate,
    validUntil: addDays(issueDate, s.validityDays),
    pricesInclVat: s.pricesInclVat,
    vatRate: s.vatRate,
    depositPct: s.depositPct,
    leadTime: s.leadTime,
    terms: s.terms,
    sections: s.sections,
  };
}

export function emptyQuote(
  t: TenantRecord,
  s: QuoteSettings,
  customer: Partial<CustomerContact> = {},
): QuoteData {
  const [transport] = s.items;
  return quoteDataSchema.parse({
    ...fromSettings(s),
    lang: t.catalog.defaultLanguage,
    customer,
    lines: [
      { id: 'building', name: 'Garaż', quantity: 1, unit: 'szt.', unitPrice: 0 },
      ...(transport ? [{ id: 'transport', quantity: 1, ...transport }] : []),
    ],
    discount: { kind: 'percent', value: 0 },
  });
}

/** Building lines from the price list for a design without an inquiry (distance unknown). */
export async function linesFromDesign(
  db: Db,
  t: TenantRecord,
  s: QuoteSettings,
  config: GarageConfig,
  lang: Lang,
): Promise<QuoteLine[]> {
  const pl = await priceListFor(db, t.id);
  const { lines } = quoteLinesFromPrice(config, t.catalog, pl && price(config, pl, t.catalog), {
    lang,
    detailed: s.detailed,
  });
  return lines.filter((l) => l.id !== 'transport');
}

export async function quoteFromInquiry(
  db: Db | Tx,
  t: TenantRecord,
  s: QuoteSettings,
  r: typeof inquiries.$inferSelect,
): Promise<QuoteData> {
  const pl = await priceListFor(db, t.id);
  const calculated = pl
    ? price(r.config, pl, t.catalog, {
        postalCode: r.postalCode,
        distanceKm: r.adjustment?.distanceKm ?? undefined,
        country: r.lang === 'de' ? 'DE' : 'PL',
      })
    : null;
  return quoteDataSchema.parse({
    ...fromSettings(s),
    lang: r.lang,
    customer: {
      name: r.contact.name,
      address: r.contact.postalCode,
      phone: r.contact.phone,
      email: r.contact.email,
    },
    ...quoteLinesFromPrice(r.config, t.catalog, calculated, {
      lang: r.lang,
      detailed: s.detailed,
      correction: r.adjustment?.correction,
      final:
        calculated && r.adjustment && pl
          ? applyAdjustments(calculated, r.adjustment, pl.rounding)
          : undefined,
    }),
  });
}

/** Columns derived from the document, kept in sync on every save. */
export const derived = (data: QuoteData) => ({
  name: data.customer.name,
  grossCents: Math.round(quoteTotals(data).gross * 100),
});

function numberScope(t: TenantRecord, u: SessionUser): SQL {
  return u.role === 'demo'
    ? eq(quotes.demoSession, u.sessionId)
    : and(eq(quotes.tenantId, t.id), isNull(quotes.demoSession))!;
}

async function nextSeq(
  tx: Tx,
  t: TenantRecord,
  u: SessionUser,
  column: typeof quotes.seq | typeof quotes.orderSeq,
): Promise<number> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`quotes:${t.id}`}))`);
  const [r] = await tx
    .select({ max: sql<number>`coalesce(max(${column}), 0)` })
    .from(quotes)
    .where(numberScope(t, u));
  return Number(r?.max ?? 0) + 1;
}

const documentNumber = (t: TenantRecord, kind: 'O' | 'Z', seq: number) =>
  `${t.inquiryPrefix}-${kind}-${warsawDate(new Date()).slice(0, 4)}-${String(seq).padStart(4, '0')}`;

export async function insertQuote(
  db: Db,
  t: TenantRecord,
  u: SessionUser,
  q: Pick<QuoteRow, 'inquiryId' | 'config' | 'data'> & { customerId?: string | null },
): Promise<QuoteRow> {
  return db.transaction(async (tx) => {
    const seq = await nextSeq(tx, t, u, quotes.seq);
    const demoSession = u.role === 'demo' ? u.sessionId : null;
    const customerId =
      q.customerId ?? (await customerFor(tx, { tenantId: t.id, demoSession }, q.data.customer));
    const [row] = await tx
      .insert(quotes)
      .values({
        ...q,
        ...derived(q.data),
        tenantId: t.id,
        demoSession,
        customerId,
        number: documentNumber(t, 'O', seq),
        seq,
      })
      .returning();
    await tx.insert(quoteEvents).values({
      quoteId: row!.id,
      userId: u.id,
      action: 'created',
      grossCents: row!.grossCents,
    });
    if (q.inquiryId) {
      await tx.insert(inquiryEvents).values({
        inquiryId: q.inquiryId,
        userId: u.id,
        type: 'quote',
        data: { action: 'created', number: row!.number },
      });
      const [inquiry] = await tx
        .select({ status: inquiries.status })
        .from(inquiries)
        .where(eq(inquiries.id, q.inquiryId));
      if (inquiry?.status === 'new') await moveInquiry(tx, u, q.inquiryId, 'new', 'contacted');
    }
    return row!;
  });
}

const lastEvent = async (db: Db | Tx, quoteId: string) =>
  (
    await db
      .select()
      .from(quoteEvents)
      .where(eq(quoteEvents.quoteId, quoteId))
      .orderBy(desc(quoteEvents.id))
      .limit(1)
  )[0];

/** One history entry per round of changes: the editor saves after every pause in typing. */
export async function recordEdit(db: Db, u: SessionUser, q: QuoteRow, grossCents: number) {
  if (q.status === 'draft') return;
  const last = await lastEvent(db, q.id);
  if (last?.action === 'edited' && last.userId === u.id)
    await db
      .update(quoteEvents)
      .set({ grossCents, createdAt: new Date() })
      .where(eq(quoteEvents.id, last.id));
  else
    await db.insert(quoteEvents).values({
      quoteId: q.id,
      userId: u.id,
      action: 'edited',
      grossCents,
    });
}

/** Changes the status and carries it over to the inquiry the offer answers. */
export async function setQuoteStatus(
  db: Db,
  t: TenantRecord,
  u: SessionUser,
  q: QuoteRow,
  status: QuoteStatus,
): Promise<void> {
  // The same status again makes sense only for a corrected offer sent once more.
  if (status === q.status) {
    if (status !== 'sent' || (await lastEvent(db, q.id))?.action !== 'edited') return;
  }
  await db.transaction(async (tx) => {
    const order =
      status === 'ordered' && !q.orderNumber
        ? await nextSeq(tx, t, u, quotes.orderSeq).then((orderSeq) => ({
            orderSeq,
            orderNumber: documentNumber(t, 'Z', orderSeq),
            orderedAt: new Date(),
          }))
        : {};
    const [row] = await tx
      .update(quotes)
      .set({ status, ...order, updatedAt: new Date() })
      .where(eq(quotes.id, q.id))
      .returning();
    await tx.insert(quoteEvents).values({
      quoteId: q.id,
      userId: u.id,
      action: status,
      grossCents: row!.grossCents,
    });
    if (!q.inquiryId) return;
    const [inquiry] = await tx
      .select({ status: inquiries.status })
      .from(inquiries)
      .where(eq(inquiries.id, q.inquiryId));
    await tx.insert(inquiryEvents).values({
      inquiryId: q.inquiryId,
      userId: u.id,
      type: 'quote',
      data: { action: status, number: row!.number, orderNumber: row!.orderNumber },
    });
    if (!inquiry) return;
    const answered = (x: QuoteStatus) => x === 'sent' || x === 'ordered';
    let next: InquiryStatus | null = null;
    if (status === 'ordered') next = 'ordered';
    // A rejected offer may be followed by another one, so the inquiry itself stays open.
    else if (q.status === 'ordered' && inquiry.status === 'ordered') next = 'quoted';
    else if (status === 'sent' && ['new', 'contacted'].includes(inquiry.status)) next = 'quoted';
    // Taken back for more work: the customer waits again, unless another offer went out.
    if (
      (status === 'draft' || status === 'ready') &&
      answered(q.status) &&
      ['quoted', 'ordered'].includes(inquiry.status)
    ) {
      const others = await tx
        .select({ status: quotes.status })
        .from(quotes)
        .where(and(eq(quotes.inquiryId, q.inquiryId), ne(quotes.id, q.id)));
      if (!others.some((o) => answered(o.status))) next = 'contacted';
    }
    if (next) await moveInquiry(tx, u, q.inquiryId, inquiry.status, next);
  });
}

async function moveInquiry(
  tx: Tx,
  u: SessionUser,
  inquiryId: string,
  from: InquiryStatus,
  to: InquiryStatus,
) {
  if (from === to) return;
  await tx
    .update(inquiries)
    .set({ status: to, updatedAt: new Date() })
    .where(eq(inquiries.id, inquiryId));
  await tx
    .insert(inquiryEvents)
    .values({ inquiryId, userId: u.id, type: 'status', data: { from, to } });
}

export async function quotePdf(
  deps: AppDeps,
  t: TenantRecord,
  u: SessionUser,
  q: QuoteRow,
): Promise<Buffer> {
  const data = quoteDataSchema.parse(q.data);
  const [brand, own, fromCustomer] = await Promise.all([
    brandFor(deps.db, t, u),
    deps.db.select().from(files).where(eq(files.quoteId, q.id)),
    q.inquiryId
      ? deps.db
          .select()
          .from(files)
          .where(and(eq(files.inquiryId, q.inquiryId), inArray(files.kind, ['site_photo'])))
      : [],
  ]);
  /** JPEG on white: small, and without transparency that would slow PDF viewers down. */
  const picture = async (rows: { kind: FileKind; path: string }[], kind: FileKind) => {
    const f = rows.find((x) => x.kind === kind);
    if (!f) return null;
    const raw = await readFile(path.join(deps.env.UPLOAD_DIR, f.path)).catch(() => null);
    return raw && sharp(raw).flatten({ background: '#FFFFFF' }).jpeg({ quality: 85 }).toBuffer();
  };
  const { cover, visual, sitePhoto } = data.sections;
  const logo = logoBytes(brand.logo?.url);
  return renderQuotePdf({
    number: q.number,
    orderNumber: q.status === 'ordered' ? q.orderNumber : null,
    orderedAt: q.orderedAt,
    data,
    config: q.config,
    catalog: t.catalog,
    company: brand.quoteSettings.company,
    brandName: t.theme.brandName,
    accent: brand.accent,
    logo:
      logo &&
      (await sharp(logo, { limitInputPixels: 4_000_000 })
        .png()
        .toBuffer()
        .catch(() => null)),
    renders: {
      front: cover || visual ? await picture(own, 'quote_front') : null,
      back: visual ? await picture(own, 'quote_back') : null,
    },
    sitePhoto: sitePhoto ? await picture(fromCustomer, 'site_photo') : null,
  });
}
