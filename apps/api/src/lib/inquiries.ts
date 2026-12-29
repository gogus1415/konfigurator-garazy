import path from 'node:path';
import { sql } from 'drizzle-orm';
import { price } from '@garage/pricing';
import {
  describeConfig,
  formatMoney,
  shortDescription,
  type InquiryInput,
  type Lang,
} from '@garage/shared';
import type { Db } from '../db/client';
import { files, inquiries, inquiryEvents, type FileKind } from '../db/schema';
import { customerFor } from './customers';
import { storeDataUrlImage, type StoredImage } from './images';
import type { Mailer, SmsSender } from './notify';
import { priceListFor, type TenantRecord } from './tenants';

export interface InquiryDeps {
  db: Db;
  uploadDir: string;
  panelUrl: string;
  mailer: Mailer;
  sms: SmsSender;
  log: { error: (obj: unknown, msg?: string) => void };
}

export function inquiryNumber(prefix: string, year: number, seq: number): string {
  return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
}

export async function createInquiry(
  deps: InquiryDeps,
  tenant: TenantRecord,
  input: InquiryInput,
): Promise<{ id: string; number: string }> {
  const { db } = deps;
  // Images are processed before the transaction so that a slow resize never holds a lock.
  const images: { kind: FileKind; img: StoredImage }[] = [];
  if (input.screenshot)
    images.push({
      kind: 'screenshot',
      img: await storeDataUrlImage(input.screenshot, deps.uploadDir, tenant.id),
    });
  if (input.sitePhoto)
    images.push({
      kind: 'site_photo',
      img: await storeDataUrlImage(input.sitePhoto, deps.uploadDir, tenant.id),
    });

  const year = new Date().getFullYear();
  const created = await db.transaction(async (tx) => {
    // Serialise numbering per tenant.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenant.id}))`);
    const r = await tx.execute<{ next: number }>(
      sql`select coalesce(max(seq), 0) + 1 as next from inquiries
          where tenant_id = ${tenant.id} and demo_session is null`,
    );
    const seq = Number(r.rows[0]?.next ?? 1);
    const number = inquiryNumber(tenant.inquiryPrefix, year, seq);
    const c = input.contact;
    const customerId = await customerFor(
      tx,
      { tenantId: tenant.id, demoSession: null },
      { name: c.name, email: c.email, phone: c.phone, address: c.postalCode, taxId: '' },
    );
    const [row] = await tx
      .insert(inquiries)
      .values({
        tenantId: tenant.id,
        customerId,
        number,
        seq,
        lang: input.lang,
        contact: c,
        name: c.name,
        email: c.email,
        phone: c.phone,
        postalCode: c.postalCode,
        config: input.config,
        configCode: input.configCode,
        width: Math.round(input.config.width * 100),
        length: Math.round(input.config.length * 100),
      })
      .returning({ id: inquiries.id });
    const id = row!.id;
    await tx.insert(inquiryEvents).values({ inquiryId: id, type: 'created', data: {} });
    if (images.length)
      await tx.insert(files).values(
        images.map(({ kind, img }) => ({
          tenantId: tenant.id,
          inquiryId: id,
          kind,
          path: img.path,
          mime: img.mime,
          size: img.size,
          width: img.width,
          height: img.height,
        })),
      );
    return { id, number };
  });

  // Notifications must never make the customer's submission fail.
  void notifyProducer(deps, tenant, input, created, images).catch((err: unknown) =>
    deps.log.error({ err }, 'inquiry notification failed'),
  );
  return created;
}

async function notifyProducer(
  deps: InquiryDeps,
  tenant: TenantRecord,
  input: InquiryInput,
  created: { id: string; number: string },
  images: { kind: FileKind; img: StoredImage }[],
) {
  const lang: Lang = tenant.catalog.defaultLanguage;
  const c = input.contact;
  const rows = describeConfig(input.config, tenant.catalog, lang);
  const pl = await priceListFor(deps.db, tenant.id);
  const estimate = pl
    ? price(input.config, pl, tenant.catalog, {
        postalCode: c.postalCode,
        country: input.lang === 'de' ? 'DE' : 'PL',
      })
    : null;
  const link = `${deps.panelUrl.replace(/\/$/, '')}/#/inquiries/${created.id}`;
  const lines = [
    `Nowe zapytanie ${created.number}`,
    '',
    `Klient: ${c.name}`,
    `Telefon: ${c.phone}`,
    `E-mail: ${c.email}`,
    `Kod pocztowy: ${c.postalCode}`,
    c.message ? `\nWiadomość:\n${c.message}\n` : '',
    'Konfiguracja:',
    ...rows.flatMap((r) => [`- ${r.label}: ${r.value}`, ...(r.items ?? []).map((i) => `    ${i}`)]),
    '',
    estimate
      ? `Wycena wewnętrzna (szacunek): ${formatMoney(lang, estimate.total, estimate.currency)}` +
        (estimate.distanceKm != null ? `, dojazd ok. ${Math.round(estimate.distanceKm)} km` : '')
      : '',
    '',
    `Szczegóły w panelu: ${link}`,
  ];
  await deps.mailer.send({
    to: tenant.notifyEmails,
    replyTo: c.email,
    subject: `Nowe zapytanie ${created.number} – ${shortDescription(input.config, lang)}`,
    text: lines.filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n'),
    attachments: images.map(({ kind, img }) => ({
      filename: `${created.number}-${kind === 'screenshot' ? 'garaz' : 'dzialka'}.${img.mime === 'image/png' ? 'png' : 'jpg'}`,
      path: path.join(deps.uploadDir, img.path),
      contentType: img.mime,
    })),
  });
}
