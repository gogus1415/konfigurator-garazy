import { rm } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { and, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  garageConfigSchema,
  hasBlockingIssues,
  quoteDataSchema,
  quoteSettingsSchema,
  quoteStatusSchema,
  validateConfig,
} from '@garage/shared';
import type { AppDeps } from '../app';
import { customers, files, inquiries, quoteEvents, quotes, users } from '../db/schema';
import { requireUser } from '../lib/auth';
import { brandFor, saveBrand } from '../lib/brand';
import { removeUnused, syncQuoteCustomer } from '../lib/customers';
import { storeDataUrlImage } from '../lib/images';
import { LOGO_DATA_URL, LOGO_MAX_CHARS, normalizeLogo } from '../lib/logo';
import {
  derived,
  emptyQuote,
  insertQuote,
  linesFromDesign,
  quoteFromInquiry,
  quotePdf,
  recordEdit,
  setQuoteStatus,
  type QuoteRow,
} from '../lib/quotes';
import { tenantScope, visibleCustomers, visibleInquiries, visibleQuotes } from '../lib/scope';
import type { TenantRecord } from '../lib/tenants';

const settingsBody = z.object({
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Kolor w formacie #RRGGBB'),
  /** undefined = keep the current logo, null = remove it. */
  logo: z.string().max(LOGO_MAX_CHARS).regex(LOGO_DATA_URL).nullable().optional(),
  quote: quoteSettingsSchema,
});
const listQuery = z.object({
  status: quoteStatusSchema.optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
const saveBody = z.object({
  data: quoteDataSchema,
  /** undefined = unchanged, null = offer without a design. */
  config: garageConfigSchema.nullable().optional(),
});
const createBody = z.object({ inquiryId: z.uuid().optional(), customerId: z.uuid().optional() });
const image = z
  .string()
  .max(6_000_000)
  .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/);

const issues = (err: z.ZodError) => err.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
const invalid = (reply: FastifyReply, list: string[] = []) =>
  reply.code(400).send({ error: 'invalid', issues: list });

/** Company settings, offers and orders. Session and CSRF checks come from panelRoutes. */
export async function quoteRoutes(app: FastifyInstance, deps: AppDeps) {
  const { db, env } = deps;
  const opts = { preHandler: requireUser };

  /* -------------------------- settings -------------------------- */

  app.get('/api/panel/settings', opts, async (req, reply) => {
    const t = await tenantScope(db, req, reply);
    if (!t) return;
    const b = await brandFor(db, t, req.user!);
    return {
      brandName: t.theme.brandName,
      accent: b.accent,
      logo: b.logo,
      quote: b.quoteSettings,
      slug: t.slug,
    };
  });

  app.put('/api/panel/settings', opts, async (req, reply) => {
    const t = await tenantScope(db, req, reply);
    if (!t) return;
    const body = settingsBody.safeParse(req.body);
    if (!body.success) return invalid(reply, issues(body.error));
    const { logo, accent, quote } = body.data;
    const current = await brandFor(db, t, req.user!);
    await saveBrand(db, t, req.user!, {
      accent: accent.toUpperCase(),
      logo: logo === undefined ? current.logo : logo ? { url: logo, alt: t.theme.brandName } : null,
      quoteSettings: quote,
    });
    return { ok: true };
  });

  /** Cleans up an uploaded logo; it is stored only when the settings form is saved. */
  app.post(
    '/api/panel/logo',
    {
      ...opts,
      bodyLimit: 12 * 1024 * 1024,
      config: { rateLimit: { max: 60, timeWindow: '15 minutes' } },
    },
    async (req, reply) => {
      const body = z.object({ file: z.string().max(12_000_000) }).safeParse(req.body);
      const url = body.success ? await normalizeLogo(body.data.file).catch(() => null) : null;
      if (!url || url.length > LOGO_MAX_CHARS) return invalid(reply);
      return { url };
    },
  );

  /* --------------------------- offers --------------------------- */

  async function load(
    req: FastifyRequest,
    reply: FastifyReply,
  ): Promise<{ t: TenantRecord; q: QuoteRow } | null> {
    const t = await tenantScope(db, req, reply);
    if (!t) return null;
    const id = z.uuid().safeParse((req.params as { id: string }).id);
    const [q] = id.success
      ? await db
          .select()
          .from(quotes)
          .where(and(eq(quotes.id, id.data), visibleQuotes(t.id, req.user!)))
          .limit(1)
      : [];
    if (!q) {
      void reply.code(404).send({ error: 'not_found' });
      return null;
    }
    return { t, q };
  }

  app.get('/api/panel/quotes', opts, async (req, reply) => {
    const t = await tenantScope(db, req, reply);
    if (!t) return;
    const p = listQuery.safeParse(req.query);
    if (!p.success) return invalid(reply);
    const mine = visibleQuotes(t.id, req.user!);
    const conds: SQL[] = [mine];
    if (p.data.status) conds.push(eq(quotes.status, p.data.status));
    if (p.data.q) {
      const like = `%${p.data.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      conds.push(
        or(ilike(quotes.name, like), ilike(quotes.number, like), ilike(quotes.orderNumber, like))!,
      );
    }
    const where = and(...conds);
    const [rows, [total], counts] = await Promise.all([
      db
        .select({
          id: quotes.id,
          number: quotes.number,
          orderNumber: quotes.orderNumber,
          status: quotes.status,
          name: quotes.name,
          grossCents: quotes.grossCents,
          createdAt: quotes.createdAt,
        })
        .from(quotes)
        .where(where)
        .orderBy(desc(quotes.createdAt))
        .limit(p.data.pageSize)
        .offset((p.data.page - 1) * p.data.pageSize),
      db.select({ n: count() }).from(quotes).where(where),
      db
        .select({ status: quotes.status, n: count() })
        .from(quotes)
        .where(mine)
        .groupBy(quotes.status),
    ]);
    return {
      items: rows.map(({ grossCents, ...r }) => ({ ...r, gross: grossCents / 100 })),
      currency: t.catalog.currency,
      total: total?.n ?? 0,
      page: p.data.page,
      pageSize: p.data.pageSize,
      counts: Object.fromEntries(counts.map((c) => [c.status, c.n])),
    };
  });

  app.post('/api/panel/quotes', opts, async (req, reply) => {
    const t = await tenantScope(db, req, reply);
    if (!t) return;
    const body = createBody.safeParse(req.body ?? {});
    if (!body.success) return invalid(reply);
    const u = req.user!;
    const { quoteSettings } = await brandFor(db, t, u);
    if (!body.data.inquiryId) {
      // From the client base: a new order of somebody who is already there.
      const [c] = body.data.customerId
        ? await db
            .select()
            .from(customers)
            .where(and(eq(customers.id, body.data.customerId), visibleCustomers(t.id, u)))
        : [];
      if (body.data.customerId && !c) return reply.code(404).send({ error: 'not_found' });
      const row = await insertQuote(db, t, u, {
        inquiryId: null,
        customerId: c?.id,
        config: null,
        data: emptyQuote(
          t,
          quoteSettings,
          c && {
            name: c.name,
            email: c.email,
            phone: c.phone,
            address: c.address,
            taxId: c.taxId,
          },
        ),
      });
      return reply.code(201).send({ id: row.id });
    }
    const [r] = await db
      .select()
      .from(inquiries)
      .where(and(eq(inquiries.id, body.data.inquiryId), visibleInquiries(t.id, u)))
      .limit(1);
    if (!r) return reply.code(404).send({ error: 'not_found' });
    const row = await insertQuote(db, t, u, {
      inquiryId: r.id,
      customerId: r.customerId,
      config: r.config,
      data: await quoteFromInquiry(db, t, quoteSettings, r),
    });
    return reply.code(201).send({ id: row.id });
  });

  app.get('/api/panel/quotes/:id', opts, async (req, reply) => {
    const r = await load(req, reply);
    if (!r) return;
    const { t, q } = r;
    const [renders, inquiry, { quoteSettings }, events] = await Promise.all([
      db.select({ n: count() }).from(files).where(eq(files.quoteId, q.id)),
      q.inquiryId
        ? db
            .select({ id: inquiries.id, number: inquiries.number })
            .from(inquiries)
            .where(eq(inquiries.id, q.inquiryId))
        : [],
      brandFor(db, t, req.user!),
      db
        .select({
          id: quoteEvents.id,
          action: quoteEvents.action,
          grossCents: quoteEvents.grossCents,
          createdAt: quoteEvents.createdAt,
          user: users.name,
        })
        .from(quoteEvents)
        .leftJoin(users, eq(users.id, quoteEvents.userId))
        .where(eq(quoteEvents.quoteId, q.id))
        .orderBy(quoteEvents.id),
    ]);
    const photos = q.inquiryId
      ? await db
          .select({ n: count() })
          .from(files)
          .where(and(eq(files.inquiryId, q.inquiryId), eq(files.kind, 'site_photo')))
      : [];
    return {
      id: q.id,
      number: q.number,
      orderNumber: q.orderNumber,
      status: q.status,
      data: q.data,
      config: q.config,
      customerId: q.customerId,
      currency: t.catalog.currency,
      inquiry: inquiry[0] ?? null,
      hasRenders: (renders[0]?.n ?? 0) > 0,
      hasSitePhoto: (photos[0]?.n ?? 0) > 0,
      items: quoteSettings.items,
      events: events.map(({ grossCents, ...e }) => ({
        ...e,
        gross: grossCents === null ? null : grossCents / 100,
      })),
    };
  });

  app.put('/api/panel/quotes/:id', opts, async (req, reply) => {
    const r = await load(req, reply);
    if (!r) return;
    const { t, q } = r;
    // The customer confirmed this content; it can be changed only after withdrawing the order.
    if (q.status === 'ordered') return reply.code(409).send({ error: 'ordered' });
    const body = saveBody.safeParse(req.body);
    if (!body.success) return invalid(reply, issues(body.error));
    const { config } = body.data;
    let { data } = body.data;
    if (config) {
      const problems = validateConfig(config, t.catalog, 'pl');
      if (hasBlockingIssues(problems))
        return invalid(
          reply,
          problems.filter((i) => i.severity === 'error').map((i) => i.message),
        );
    }
    // A design added to an offer whose building has no price yet: take it from the price list.
    const blank = data.lines.findIndex((l) => l.id === 'building' && l.unitPrice === 0);
    if (config && blank >= 0) {
      const { quoteSettings } = await brandFor(db, t, req.user!);
      const priced = await linesFromDesign(db, t, quoteSettings, config, data.lang);
      data = { ...data, lines: data.lines.toSpliced(blank, 1, ...priced) };
    }
    const customerId = await db.transaction(async (tx) => {
      await tx
        .update(quotes)
        .set({
          data,
          ...derived(data),
          ...(config === undefined ? {} : { config }),
          updatedAt: new Date(),
        })
        .where(eq(quotes.id, q.id));
      await syncQuoteCustomer(tx, q, data.customer);
      const [saved] = await tx
        .select({ customerId: quotes.customerId })
        .from(quotes)
        .where(eq(quotes.id, q.id));
      return saved!.customerId;
    });
    const changed =
      !isDeepStrictEqual(data, quoteDataSchema.parse(q.data)) ||
      (config !== undefined && !isDeepStrictEqual(config, q.config));
    if (changed) await recordEdit(db, req.user!, q, derived(data).grossCents);
    // Old pictures show another building.
    if (config !== undefined) await dropRenders(q.id);
    return { ok: true, customerId };
  });

  async function dropRenders(quoteId: string) {
    const old = await db
      .delete(files)
      .where(eq(files.quoteId, quoteId))
      .returning({ path: files.path });
    await Promise.all(old.map((f) => rm(path.join(env.UPLOAD_DIR, f.path), { force: true })));
  }

  /** 3D pictures drawn by the browser (the server has no GPU). */
  app.put(
    '/api/panel/quotes/:id/renders',
    { ...opts, bodyLimit: 14 * 1024 * 1024 },
    async (req, reply) => {
      const r = await load(req, reply);
      if (!r) return;
      if (!r.q.config) return reply.code(409).send({ error: 'no_design' });
      const body = z.object({ front: image, back: image }).safeParse(req.body);
      if (!body.success) return invalid(reply);
      const stored = await Promise.all(
        ([body.data.front, body.data.back] as const).map((d) =>
          storeDataUrlImage(d, env.UPLOAD_DIR, r.t.id),
        ),
      ).catch(() => null);
      if (!stored) return invalid(reply);
      await dropRenders(r.q.id);
      await db.insert(files).values(
        stored.map((img, i) => ({
          ...img,
          tenantId: r.t.id,
          quoteId: r.q.id,
          kind: i === 0 ? ('quote_front' as const) : ('quote_back' as const),
        })),
      );
      return { ok: true };
    },
  );

  app.patch('/api/panel/quotes/:id/status', opts, async (req, reply) => {
    const r = await load(req, reply);
    if (!r) return;
    const body = z.object({ status: quoteStatusSchema }).safeParse(req.body);
    if (!body.success) return invalid(reply);
    await setQuoteStatus(db, r.t, req.user!, r.q, body.data.status);
    return { ok: true };
  });

  /** A new draft with the same content, e.g. a cheaper variant. */
  app.post('/api/panel/quotes/:id/copy', opts, async (req, reply) => {
    const r = await load(req, reply);
    if (!r) return;
    const { inquiryId, customerId, config, data } = r.q;
    const row = await insertQuote(db, r.t, req.user!, { inquiryId, customerId, config, data });
    return reply.code(201).send({ id: row.id });
  });

  app.delete('/api/panel/quotes/:id', opts, async (req, reply) => {
    const r = await load(req, reply);
    if (!r) return;
    if (r.q.status === 'ordered') return reply.code(409).send({ error: 'ordered' });
    await deleteQuotes(deps, eq(quotes.id, r.q.id));
    return { ok: true };
  });

  // Laying out a PDF takes the server about half a second, and the demo login is shared.
  const pdfOpts = { ...opts, config: { rateLimit: { max: 200, timeWindow: '15 minutes' } } };
  app.get('/api/panel/quotes/:id/pdf', pdfOpts, async (req, reply) => {
    const r = await load(req, reply);
    if (!r) return;
    const pdf = await quotePdf(deps, r.t, req.user!, r.q);
    const ordered = r.q.status === 'ordered' && r.q.orderNumber;
    const name = ordered ? `Zamowienie-${r.q.orderNumber}` : `Oferta-${r.q.number}`;
    const disposition = (req.query as { download?: string }).download ? 'attachment' : 'inline';
    return reply
      .header('content-type', 'application/pdf')
      .header('cache-control', 'private, no-store')
      .header('content-disposition', `${disposition}; filename="${name}.pdf"`)
      .send(pdf);
  });
}

/** Removes offers together with their pictures on disk. */
export async function deleteQuotes(deps: AppDeps, where: SQL) {
  const pictures = await deps.db
    .select({ path: files.path })
    .from(files)
    .innerJoin(quotes, eq(quotes.id, files.quoteId))
    .where(where);
  const gone = await deps.db
    .delete(quotes)
    .where(where)
    .returning({ customerId: quotes.customerId });
  await removeUnused(
    deps.db,
    gone.map((q) => q.customerId),
  );
  await Promise.all(
    pictures.map((f) => rm(path.join(deps.env.UPLOAD_DIR, f.path), { force: true })),
  );
}
