import { createReadStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { and, count, desc, eq, gte, ilike, inArray, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { applyAdjustments, billOfMaterials, price } from '@garage/pricing';
import {
  describeConfig,
  inquiryStatusSchema,
  shortDescription,
  TODO_STATUSES,
} from '@garage/shared';
import {
  files,
  inquiries,
  inquiryEvents,
  quotes,
  sessions,
  tenants,
  users,
  type PriceAdjustment,
} from '../db/schema';
import type { AppDeps } from '../app';
import {
  SESSION_COOKIE,
  checkPassword,
  consumePasswordReset,
  createPasswordReset,
  createSession,
  requireUser,
  sessionUser,
  setSessionCookie,
  type SessionUser,
} from '../lib/auth';
import {
  copyToDemoSession,
  ensureDemoUser,
  findOwnInquiry,
  ownInquiryIds,
  seedDemoSession,
} from '../lib/demo';
import { brandFor, saveBrand } from '../lib/brand';
import { normalizeLogo } from '../lib/logo';
import { removeUnused } from '../lib/customers';
import { tenantScope, visibleInquiries } from '../lib/scope';
import { deleteQuotes } from './quotes';
import { findTenantById, priceListFor, toPublicTenant } from '../lib/tenants';
import { toCsv } from '../lib/csv';

const loginBody = z.object({ email: z.string().trim().max(200), password: z.string().max(200) });
const demoBody = z.object({
  name: z.string().trim().max(60).optional(),
  accent: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  logo: z.string().max(11_000_000).optional(),
});
const passwordSchema = z.string().min(1).max(200);
const listQuery = z.object({
  /** `todo` = everything the producer still has to answer. */
  status: z.union([inquiryStatusSchema, z.literal('todo')]).optional(),
  q: z.string().trim().max(100).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
const adjustmentBody = z.object({
  correction: z.number().min(-1_000_000).max(1_000_000),
  discountPct: z.number().min(0).max(100),
  distanceKm: z.number().min(0).max(5000).nullable(),
});
const uuid = z.uuid();

export async function panelRoutes(app: FastifyInstance, deps: AppDeps) {
  const { db, env } = deps;
  const panelUrl = (env.PANEL_URL ?? `${env.PUBLIC_URL}/panel`).replace(/\/$/, '');

  app.decorateRequest('user', null);

  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/panel/')) return;
    // CSRF: every state-changing request must carry a custom header, which a foreign
    // page cannot send without a CORS preflight (and we never allow one). Cookies are
    // SameSite=Strict on top of that.
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-garage'] !== '1')
      return reply.code(403).send({ error: 'csrf' });
    req.user = await sessionUser(db, req.cookies[SESSION_COOKIE]);
  });

  const scope = (req: FastifyRequest, reply: FastifyReply) => tenantScope(db, req, reply);

  async function loadInquiry(tenantId: string, u: SessionUser, id: string) {
    if (!uuid.safeParse(id).success) return null;
    const [row] = await db
      .select()
      .from(inquiries)
      .where(and(eq(inquiries.id, id), visibleInquiries(tenantId, u)))
      .limit(1);
    return row ?? null;
  }

  /* ---------------------------- auth ---------------------------- */

  app.post(
    '/api/panel/auth/login',
    { config: { rateLimit: { max: env.LOGIN_RATE_LIMIT, timeWindow: '15 minutes' } } },
    async (req, reply) => {
      const body = loginBody.safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid' });
      const u = await checkPassword(db, body.data.email, body.data.password);
      if (!u) return reply.code(401).send({ error: 'invalid_credentials' });
      await purgeExpiredSessions(deps);
      const session = await createSession(db, u);
      if (u.role === 'demo') {
        const t = u.tenantId ? await findTenantById(db, u.tenantId) : null;
        if (t) {
          await seedDemoSession(db, t, u.id, session.id);
          for (const id of ownInquiryIds(req)) await copyToDemoSession(deps, t.id, id, session.id);
        }
      }
      setSessionCookie(reply, session.token, env.COOKIE_SECURE, u.role);
      return { ok: true };
    },
  );

  /** One click from the page for companies: no password, own samples, optionally own branding. */
  app.post(
    '/api/panel/auth/demo',
    {
      bodyLimit: 12 * 1024 * 1024,
      config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
    },
    async (req, reply) => {
      const body = demoBody.safeParse(req.body ?? {});
      if (!body.success) return reply.code(400).send({ error: 'invalid' });
      const demo = await ensureDemoUser(db);
      if (!demo) return reply.code(404).send({ error: 'not_found' });
      const t = demo.tenant;
      const { name, accent, logo } = body.data;
      const logoUrl = logo ? await normalizeLogo(logo).catch(() => null) : null;

      // Coming back continues the same visit instead of starting from new samples.
      let u = req.user?.role === 'demo' && req.user.tenantId === t.id ? req.user : null;
      if (!u) {
        await purgeExpiredSessions(deps);
        const session = await createSession(db, { id: demo.id, role: 'demo' });
        await seedDemoSession(db, t, demo.id, session.id);
        for (const id of ownInquiryIds(req)) await copyToDemoSession(deps, t.id, id, session.id);
        setSessionCookie(reply, session.token, env.COOKIE_SECURE, 'demo');
        u = {
          id: demo.id,
          email: '',
          name: '',
          role: 'demo',
          tenantId: t.id,
          sessionId: session.id,
        };
      }
      if (name || accent || logoUrl) {
        const now = await brandFor(db, t, u);
        const { company } = now.quoteSettings;
        await saveBrand(db, t, u, {
          accent: accent ?? now.accent,
          logo: logoUrl ? { url: logoUrl, alt: name || 'Logo' } : now.logo,
          quoteSettings: {
            ...now.quoteSettings,
            company: { ...company, name: name || company.name },
          },
        });
      }
      return { ok: true };
    },
  );

  app.post('/api/panel/auth/logout', async (req, reply) => {
    if (req.user) await endSessions(deps, [req.user.sessionId]);
    void reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/api/panel/auth/me', { preHandler: requireUser }, async (req) => {
    const u = req.user!;
    const t = u.tenantId ? await findTenantById(db, u.tenantId) : null;
    const allTenants =
      u.role === 'admin'
        ? await db
            .select({ slug: tenants.slug, name: tenants.name })
            .from(tenants)
            .orderBy(tenants.name)
        : [];
    return {
      user: { email: u.email, name: u.name, role: u.role },
      tenant: t
        ? {
            slug: t.slug,
            name:
              u.role === 'demo' ? (await brandFor(db, t, u)).quoteSettings.company.name : t.name,
          }
        : null,
      tenants: allTenants,
    };
  });

  app.post(
    '/api/panel/auth/reset-request',
    { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } },
    async (req) => {
      const email = z.object({ email: z.email() }).safeParse(req.body);
      if (email.success) {
        const [u] = await db
          .select({ id: users.id, email: users.email })
          .from(users)
          // The demo login is shared, so nobody may take it over by changing its password.
          .where(
            and(
              eq(sql`lower(${users.email})`, email.data.email.toLowerCase()),
              ne(users.role, 'demo'),
            ),
          )
          .limit(1);
        if (u) {
          const token = await createPasswordReset(db, u.id);
          await deps.mailer
            .send({
              to: [u.email],
              subject: 'Reset hasła do panelu',
              text: `Aby ustawić nowe hasło, otwórz link (ważny 60 minut):\n\n${panelUrl}/#/reset/${token}\n\nJeśli to nie Ty, zignoruj tę wiadomość.`,
            })
            .catch((err: unknown) => req.log.error({ err }, 'reset mail failed'));
        }
      }
      // Same answer whether or not the address exists.
      return { ok: true };
    },
  );

  app.post(
    '/api/panel/auth/reset',
    { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const body = z.object({ token: z.string().min(20).max(100), password: passwordSchema });
      const p = body.safeParse(req.body);
      if (!p.success) return reply.code(400).send({ error: 'invalid' });
      const userId = await consumePasswordReset(db, p.data.token, p.data.password);
      if (!userId) return reply.code(400).send({ error: 'invalid_token' });
      return { ok: true };
    },
  );

  /** Demo login: show an inquiry the visitor sent from another device. */
  app.post(
    '/api/panel/demo/own-inquiry',
    { preHandler: requireUser, config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } },
    async (req, reply) => {
      const u = req.user!;
      if (u.role !== 'demo' || !u.tenantId) return reply.code(403).send({ error: 'forbidden' });
      const body = z
        .object({ number: z.string().trim().min(3).max(40), email: z.string().trim().max(200) })
        .safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid' });
      const src = await findOwnInquiry(db, u.tenantId, body.data.number, body.data.email);
      const id = src && (await copyToDemoSession(deps, u.tenantId, src, u.sessionId));
      if (!id) return reply.code(404).send({ error: 'not_found' });
      return { id };
    },
  );

  /* -------------------------- inquiries ------------------------- */

  app.get('/api/panel/tenant', { preHandler: requireUser }, async (req, reply) => {
    const t = await scope(req, reply);
    if (!t) return;
    const brand = await brandFor(db, t, req.user!);
    return toPublicTenant({ ...t, theme: { ...t.theme, logo: brand.logo, accent: brand.accent } });
  });

  function filters(tenantId: string, u: SessionUser, q: z.infer<typeof listQuery>): SQL {
    const conds: SQL[] = [visibleInquiries(tenantId, u)];
    if (q.status === 'todo') conds.push(inArray(inquiries.status, [...TODO_STATUSES]));
    else if (q.status) conds.push(eq(inquiries.status, q.status));
    if (q.from) conds.push(gte(inquiries.createdAt, new Date(`${q.from}T00:00:00`)));
    if (q.to)
      conds.push(lt(inquiries.createdAt, new Date(Date.parse(`${q.to}T00:00:00`) + 86_400_000)));
    if (q.q) {
      const like = `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      conds.push(
        or(
          ilike(inquiries.name, like),
          ilike(inquiries.email, like),
          ilike(inquiries.phone, like),
          ilike(inquiries.postalCode, like),
          ilike(inquiries.number, like),
        )!,
      );
    }
    return and(...conds)!;
  }

  app.get('/api/panel/inquiries', { preHandler: requireUser }, async (req, reply) => {
    const t = await scope(req, reply);
    if (!t) return;
    const q = listQuery.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: 'invalid' });
    const where = filters(t.id, req.user!, q.data);
    const [rows, [total], counts] = await Promise.all([
      db
        .select({
          id: inquiries.id,
          number: inquiries.number,
          createdAt: inquiries.createdAt,
          status: inquiries.status,
          name: inquiries.name,
          phone: inquiries.phone,
          email: inquiries.email,
          postalCode: inquiries.postalCode,
          width: inquiries.width,
          length: inquiries.length,
        })
        .from(inquiries)
        .where(where)
        .orderBy(desc(inquiries.createdAt))
        .limit(q.data.pageSize)
        .offset((q.data.page - 1) * q.data.pageSize),
      db.select({ n: count() }).from(inquiries).where(where),
      db
        .select({ status: inquiries.status, n: count() })
        .from(inquiries)
        .where(visibleInquiries(t.id, req.user!))
        .groupBy(inquiries.status),
    ]);
    const offers = rows.length
      ? await db
          .select({
            inquiryId: quotes.inquiryId,
            status: quotes.status,
            grossCents: quotes.grossCents,
          })
          .from(quotes)
          .where(
            inArray(
              quotes.inquiryId,
              rows.map((r) => r.id),
            ),
          )
          .orderBy(desc(quotes.createdAt))
      : [];
    /** The order, or else the newest offer that is still in play. */
    const offerOf = (id: string) => {
      const all = offers.filter((o) => o.inquiryId === id);
      const o =
        all.find((x) => x.status === 'ordered') ??
        all.find((x) => x.status !== 'rejected') ??
        all[0];
      return o ? { status: o.status, gross: o.grossCents / 100, count: all.length } : null;
    };
    return {
      items: rows.map((r) => ({
        ...r,
        width: r.width / 100,
        length: r.length / 100,
        quote: offerOf(r.id),
      })),
      currency: t.catalog.currency,
      total: total?.n ?? 0,
      page: q.data.page,
      pageSize: q.data.pageSize,
      counts: Object.fromEntries(counts.map((c) => [c.status, c.n])),
    };
  });

  app.get('/api/panel/inquiries.csv', { preHandler: requireUser }, async (req, reply) => {
    const t = await scope(req, reply);
    if (!t) return;
    const q = listQuery.omit({ page: true, pageSize: true }).safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: 'invalid' });
    const rows = await db
      .select()
      .from(inquiries)
      .where(filters(t.id, req.user!, { ...q.data, page: 1, pageSize: 1 }))
      .orderBy(desc(inquiries.createdAt))
      .limit(10_000);
    const pl = await priceListFor(db, t.id);
    const lang = t.catalog.defaultLanguage;
    const csv = toCsv(
      [
        'Numer',
        'Data',
        'Status',
        'Klient',
        'Telefon',
        'E-mail',
        'Kod pocztowy',
        'Szerokość [m]',
        'Długość [m]',
        'Wysokość [m]',
        'Opis',
        'Specyfikacja',
        'Wycena wewnętrzna',
      ],
      rows.map((r) => {
        const spec = describeConfig(r.config, t.catalog, lang)
          .map((s) => `${s.label}: ${s.value}${s.items?.length ? ` (${s.items.join('; ')})` : ''}`)
          .join(' | ');
        const total = pl
          ? applyAdjustments(
              price(r.config, pl, t.catalog, {
                postalCode: r.postalCode,
                distanceKm: r.adjustment?.distanceKm ?? undefined,
                country: r.lang === 'de' ? 'DE' : 'PL',
              }),
              r.adjustment ?? {},
              pl.rounding,
            )
          : '';
        return [
          r.number,
          r.createdAt.toISOString().slice(0, 16).replace('T', ' '),
          r.status,
          r.name,
          r.phone,
          r.email,
          r.postalCode,
          (r.width / 100).toFixed(2).replace('.', ','),
          (r.length / 100).toFixed(2).replace('.', ','),
          r.config.height.toFixed(2).replace('.', ','),
          shortDescription(r.config, lang),
          spec,
          total,
        ];
      }),
    );
    void reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header(
        'content-disposition',
        `attachment; filename="zapytania-${t.slug}-${new Date().toISOString().slice(0, 10)}.csv"`,
      );
    return csv;
  });

  function priced(
    t: NonNullable<Awaited<ReturnType<typeof findTenantById>>>,
    r: typeof inquiries.$inferSelect,
    pl: Awaited<ReturnType<typeof priceListFor>>,
  ) {
    if (!pl) return null;
    const adj: PriceAdjustment = r.adjustment ?? {
      correction: 0,
      discountPct: 0,
      distanceKm: null,
    };
    const result = price(r.config, pl, t.catalog, {
      postalCode: r.postalCode,
      distanceKm: adj.distanceKm ?? undefined,
      country: r.lang === 'de' ? 'DE' : 'PL',
    });
    return {
      ...result,
      adjustment: adj,
      final: applyAdjustments(result, adj, pl.rounding),
      bom: billOfMaterials(r.config, t.catalog),
    };
  }

  app.get('/api/panel/inquiries/:id', { preHandler: requireUser }, async (req, reply) => {
    const t = await scope(req, reply);
    if (!t) return;
    const r = await loadInquiry(t.id, req.user!, (req.params as { id: string }).id);
    if (!r) return reply.code(404).send({ error: 'not_found' });
    const [events, fileRows, pl, offers] = await Promise.all([
      db
        .select({
          id: inquiryEvents.id,
          type: inquiryEvents.type,
          data: inquiryEvents.data,
          createdAt: inquiryEvents.createdAt,
          user: users.name,
          userEmail: users.email,
        })
        .from(inquiryEvents)
        .leftJoin(users, eq(users.id, inquiryEvents.userId))
        .where(eq(inquiryEvents.inquiryId, r.id))
        .orderBy(inquiryEvents.createdAt, inquiryEvents.id),
      db
        .select({
          id: files.id,
          kind: files.kind,
          mime: files.mime,
          width: files.width,
          height: files.height,
        })
        .from(files)
        .where(eq(files.inquiryId, r.id)),
      priceListFor(db, t.id),
      db
        .select({
          id: quotes.id,
          number: quotes.number,
          orderNumber: quotes.orderNumber,
          status: quotes.status,
          grossCents: quotes.grossCents,
          createdAt: quotes.createdAt,
        })
        .from(quotes)
        .where(eq(quotes.inquiryId, r.id))
        .orderBy(desc(quotes.createdAt)),
    ]);
    const lang = t.catalog.defaultLanguage;
    return {
      inquiry: {
        id: r.id,
        number: r.number,
        status: r.status,
        lang: r.lang,
        createdAt: r.createdAt,
        contact: r.contact,
        config: r.config,
        configCode: r.configCode,
        customerId: r.customerId,
      },
      spec: describeConfig(r.config, t.catalog, lang),
      events,
      files: fileRows,
      quotes: offers.map(({ grossCents, ...q }) => ({ ...q, gross: grossCents / 100 })),
      price: priced(t, r, pl),
    };
  });

  app.patch('/api/panel/inquiries/:id/status', { preHandler: requireUser }, async (req, reply) => {
    const t = await scope(req, reply);
    if (!t) return;
    const r = await loadInquiry(t.id, req.user!, (req.params as { id: string }).id);
    if (!r) return reply.code(404).send({ error: 'not_found' });
    const body = z.object({ status: inquiryStatusSchema }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    if (body.data.status === r.status) return { ok: true };
    await db.transaction(async (tx) => {
      await tx
        .update(inquiries)
        .set({ status: body.data.status, updatedAt: new Date() })
        .where(eq(inquiries.id, r.id));
      await tx.insert(inquiryEvents).values({
        inquiryId: r.id,
        userId: req.user!.id,
        type: 'status',
        data: { from: r.status, to: body.data.status },
      });
    });
    return { ok: true };
  });

  app.post('/api/panel/inquiries/:id/notes', { preHandler: requireUser }, async (req, reply) => {
    const t = await scope(req, reply);
    if (!t) return;
    const r = await loadInquiry(t.id, req.user!, (req.params as { id: string }).id);
    if (!r) return reply.code(404).send({ error: 'not_found' });
    const body = z.object({ text: z.string().trim().min(1).max(5000) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    await db.insert(inquiryEvents).values({
      inquiryId: r.id,
      userId: req.user!.id,
      type: 'note',
      data: { text: body.data.text },
    });
    return reply.code(201).send({ ok: true });
  });

  app.put(
    '/api/panel/inquiries/:id/adjustment',
    { preHandler: requireUser },
    async (req, reply) => {
      const t = await scope(req, reply);
      if (!t) return;
      const r = await loadInquiry(t.id, req.user!, (req.params as { id: string }).id);
      if (!r) return reply.code(404).send({ error: 'not_found' });
      const body = adjustmentBody.safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid' });
      await db.transaction(async (tx) => {
        await tx
          .update(inquiries)
          .set({ adjustment: body.data, updatedAt: new Date() })
          .where(eq(inquiries.id, r.id));
        await tx.insert(inquiryEvents).values({
          inquiryId: r.id,
          userId: req.user!.id,
          type: 'price',
          data: { ...body.data },
        });
      });
      const pl = await priceListFor(db, t.id);
      return { price: priced(t, { ...r, adjustment: body.data }, pl) };
    },
  );

  app.get(
    '/api/panel/inquiries/:id/files/:fileId',
    { preHandler: requireUser },
    async (req, reply) => {
      const t = await scope(req, reply);
      if (!t) return;
      const { id, fileId } = req.params as { id: string; fileId: string };
      const r = await loadInquiry(t.id, req.user!, id);
      if (!r || !uuid.safeParse(fileId).success)
        return reply.code(404).send({ error: 'not_found' });
      const [f] = await db
        .select()
        .from(files)
        .where(and(eq(files.id, fileId), eq(files.inquiryId, r.id), eq(files.tenantId, t.id)))
        .limit(1);
      if (!f) return reply.code(404).send({ error: 'not_found' });
      const abs = path.resolve(env.UPLOAD_DIR, f.path);
      if (!abs.startsWith(path.resolve(env.UPLOAD_DIR) + path.sep))
        return reply.code(404).send({ error: 'not_found' });
      void reply
        .header('content-type', f.mime)
        .header('cache-control', 'private, max-age=86400')
        .header(
          'content-disposition',
          `inline; filename="${r.number}-${f.kind}.${f.mime === 'image/png' ? 'png' : 'jpg'}"`,
        );
      return reply.send(createReadStream(abs));
    },
  );

  /** RODO: everything stored about the customer of one inquiry. */
  app.get('/api/panel/inquiries/:id/export', { preHandler: requireUser }, async (req, reply) => {
    const t = await scope(req, reply);
    if (!t) return;
    const r = await loadInquiry(t.id, req.user!, (req.params as { id: string }).id);
    if (!r) return reply.code(404).send({ error: 'not_found' });
    const events = await db
      .select({
        type: inquiryEvents.type,
        data: inquiryEvents.data,
        createdAt: inquiryEvents.createdAt,
      })
      .from(inquiryEvents)
      .where(eq(inquiryEvents.inquiryId, r.id));
    const offers = await db
      .select({
        number: quotes.number,
        orderNumber: quotes.orderNumber,
        status: quotes.status,
        createdAt: quotes.createdAt,
        content: quotes.data,
      })
      .from(quotes)
      .where(eq(quotes.inquiryId, r.id));
    await db
      .insert(inquiryEvents)
      .values({ inquiryId: r.id, userId: req.user!.id, type: 'export', data: {} });
    void reply.header(
      'content-disposition',
      `attachment; filename="dane-klienta-${r.number}.json"`,
    );
    return {
      exportedAt: new Date().toISOString(),
      controller: t.name,
      inquiry: {
        number: r.number,
        createdAt: r.createdAt,
        status: r.status,
        contact: r.contact,
        config: r.config,
      },
      offers,
      history: events.filter((e) => e.type !== 'note'),
    };
  });

  /** RODO: delete the inquiry, its history and files. */
  app.delete('/api/panel/inquiries/:id', { preHandler: requireUser }, async (req, reply) => {
    const t = await scope(req, reply);
    if (!t) return;
    const r = await loadInquiry(t.id, req.user!, (req.params as { id: string }).id);
    if (!r) return reply.code(404).send({ error: 'not_found' });
    await deleteWithCopies(deps, [r]);
    req.log.info({ inquiry: r.number, tenant: t.slug }, 'inquiry deleted');
    return { ok: true };
  });
}

/** Copies shown to demo visitors go together with the original. */
export async function deleteWithCopies(
  deps: AppDeps,
  rows: Pick<typeof inquiries.$inferSelect, 'id' | 'tenantId' | 'number' | 'demoSession'>[],
) {
  const ids = new Set(rows.map((r) => r.id));
  for (const r of rows.filter((x) => !x.demoSession)) {
    const copies = await deps.db
      .select({ id: inquiries.id })
      .from(inquiries)
      .where(and(eq(inquiries.tenantId, r.tenantId), eq(inquiries.number, r.number)));
    for (const c of copies) ids.add(c.id);
  }
  await deleteInquiries(deps, [...ids]);
}

/** Removes inquiries with their files from disk; history and file rows cascade. */
export async function deleteInquiries(deps: AppDeps, ids: string[]) {
  if (ids.length === 0) return;
  for (const id of ids) {
    const fileRows = await deps.db
      .select({ path: files.path })
      .from(files)
      .where(eq(files.inquiryId, id));
    await deleteQuotes(deps, eq(quotes.inquiryId, id));
    const gone = await deps.db
      .delete(inquiries)
      .where(eq(inquiries.id, id))
      .returning({ customerId: inquiries.customerId });
    await removeUnused(
      deps.db,
      gone.map((r) => r.customerId),
    );
    await Promise.all(
      fileRows.map((f) => rm(path.join(deps.env.UPLOAD_DIR, f.path), { force: true })),
    );
  }
}

/** Ends sessions together with the sample data (and uploaded photos) of demo logins. */
export async function endSessions(deps: AppDeps, ids: string[]) {
  if (ids.length === 0) return;
  const own = await deps.db
    .select({ id: inquiries.id })
    .from(inquiries)
    .where(inArray(inquiries.demoSession, ids));
  await deleteInquiries(
    deps,
    own.map((o) => o.id),
  );
  await deleteQuotes(deps, inArray(quotes.demoSession, ids));
  await deps.db.delete(sessions).where(inArray(sessions.id, ids));
}

export async function purgeExpiredSessions(deps: AppDeps) {
  const old = await deps.db
    .select({ id: sessions.id })
    .from(sessions)
    .where(lt(sessions.expiresAt, new Date()));
  await endSessions(
    deps,
    old.map((o) => o.id),
  );
}

/** Deletes inquiries older than each tenant's retention period. Returns the number removed. */
export async function applyRetention(deps: AppDeps): Promise<number> {
  const old = await deps.db
    .select({ id: inquiries.id })
    .from(inquiries)
    .innerJoin(tenants, eq(tenants.id, inquiries.tenantId))
    .where(
      lt(inquiries.createdAt, sql`now() - make_interval(months => ${tenants.retentionMonths})`),
    );
  await deleteInquiries(
    deps,
    old.map((o) => o.id),
  );
  // Offers written without an inquiry hold customer data too.
  await deleteQuotes(
    deps,
    sql`${quotes.inquiryId} is null and ${quotes.createdAt} < now() - make_interval(months =>
      (select ${tenants.retentionMonths} from ${tenants} where ${tenants.id} = ${quotes.tenantId}))`,
  );
  return old.length;
}
