import { and, count, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  catalogSchema,
  garageConfigSchema,
  hasBlockingIssues,
  priceListSchema,
  publicTenantSchema,
  tenantSlugSchema,
  themeSchema,
  validateConfig,
} from '@garage/shared';
import demo from '@garage/shared/tenants/demo.json';
import demoPrices from '@garage/shared/tenants/demo-prices.json';
import type { AppDeps } from '../app';
import { catalogs, inquiries, priceLists, sessions, tenants, users } from '../db/schema';
import { upsertUser } from '../db/seed';
import { findTenantBySlug, priceListFor } from '../lib/tenants';
import { endSessions } from './panel';

const originSchema = z
  .string()
  .trim()
  .regex(/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i, 'Domena w formacie https://www.przyklad.pl');

const settingsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  theme: themeSchema,
  defaults: garageConfigSchema,
  allowedOrigins: z.array(originSchema).max(20),
  notifyEmails: z.array(z.email()).max(10),
  inquiryPrefix: z
    .string()
    .trim()
    .regex(/^[A-Z]{1,4}$/, '1–4 wielkie litery'),
  retentionMonths: z.number().int().min(1).max(120),
  active: z.boolean(),
});

/** zod issues → "path: message" lines shown next to the JSON editor. */
function issues(err: z.ZodError) {
  return err.issues.map((i) => `${i.path.join('.') || '(główny obiekt)'}: ${i.message}`);
}

async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  if (!req.user) return reply.code(401).send({ error: 'unauthorized' });
  if (req.user.role !== 'admin') return reply.code(403).send({ error: 'forbidden' });
}

export async function adminRoutes(app: FastifyInstance, deps: AppDeps) {
  const { db } = deps;
  const opts = { preHandler: requireAdmin };
  const slugOf = (req: FastifyRequest) => (req.params as { slug: string }).slug;

  app.get('/api/panel/admin/tenants', opts, async () => {
    const rows = await db
      .select({
        slug: tenants.slug,
        name: tenants.name,
        active: tenants.active,
        createdAt: tenants.createdAt,
        inquiries: count(inquiries.id),
      })
      .from(tenants)
      .leftJoin(inquiries, and(eq(inquiries.tenantId, tenants.id), isNull(inquiries.demoSession)))
      .groupBy(tenants.id)
      .orderBy(tenants.name);
    return { items: rows };
  });

  app.post('/api/panel/admin/tenants', opts, async (req, reply) => {
    const body = z
      .object({ slug: tenantSlugSchema, name: z.string().trim().min(2).max(120) })
      .safeParse(req.body);
    if (!body.success)
      return reply.code(400).send({ error: 'invalid', issues: issues(body.error) });
    if (await findTenantBySlug(db, body.data.slug))
      return reply.code(409).send({ error: 'exists', issues: ['slug: ten adres jest już zajęty'] });
    // A new producer starts from the demo template; the admin then edits it.
    const template = publicTenantSchema.parse(demo);
    const theme = { ...template.theme, brandName: body.data.name, logo: null };
    await db.transaction(async (tx) => {
      const [t] = await tx
        .insert(tenants)
        .values({
          slug: body.data.slug,
          name: body.data.name,
          theme,
          defaults: template.defaults,
          inquiryPrefix:
            body.data.slug
              .replace(/[^a-z]/g, '')
              .slice(0, 2)
              .toUpperCase() || 'Z',
        })
        .returning({ id: tenants.id });
      await tx.insert(catalogs).values({ tenantId: t!.id, data: template.catalog });
      await tx
        .insert(priceLists)
        .values({ tenantId: t!.id, data: priceListSchema.parse(demoPrices) });
    });
    return reply.code(201).send({ slug: body.data.slug });
  });

  app.get('/api/panel/admin/tenants/:slug', opts, async (req, reply) => {
    const t = await findTenantBySlug(db, slugOf(req));
    if (!t) return reply.code(404).send({ error: 'not_found' });
    const [pl, userRows] = await Promise.all([
      priceListFor(db, t.id),
      db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          role: users.role,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.tenantId, t.id))
        .orderBy(users.email),
    ]);
    return {
      slug: t.slug,
      settings: {
        name: t.name,
        theme: t.theme,
        defaults: t.defaults,
        allowedOrigins: t.allowedOrigins,
        notifyEmails: t.notifyEmails,
        inquiryPrefix: t.inquiryPrefix,
        retentionMonths: t.retentionMonths,
        active: t.active,
      },
      catalog: t.catalog,
      priceList: pl,
      users: userRows,
    };
  });

  app.put('/api/panel/admin/tenants/:slug', opts, async (req, reply) => {
    const t = await findTenantBySlug(db, slugOf(req));
    if (!t) return reply.code(404).send({ error: 'not_found' });
    const body = settingsSchema.safeParse(req.body);
    if (!body.success)
      return reply.code(400).send({ error: 'invalid', issues: issues(body.error) });
    const defaultsIssues = validateConfig(body.data.defaults, t.catalog, 'pl');
    if (hasBlockingIssues(defaultsIssues))
      return reply.code(400).send({
        error: 'invalid',
        issues: defaultsIssues
          .filter((i) => i.severity === 'error')
          .map((i) => `defaults: ${i.message}`),
      });
    await db.update(tenants).set(body.data).where(eq(tenants.id, t.id));
    return { ok: true };
  });

  app.put('/api/panel/admin/tenants/:slug/catalog', opts, async (req, reply) => {
    const t = await findTenantBySlug(db, slugOf(req));
    if (!t) return reply.code(404).send({ error: 'not_found' });
    const body = z.object({ catalog: catalogSchema }).safeParse(req.body);
    if (!body.success)
      return reply.code(400).send({ error: 'invalid', issues: issues(body.error) });
    const catalog = body.data.catalog;
    // The default configuration must stay valid with the new catalog.
    const defaultsIssues = validateConfig(t.defaults, catalog, 'pl');
    if (hasBlockingIssues(defaultsIssues))
      return reply.code(400).send({
        error: 'invalid',
        issues: [
          'Domyślna konfiguracja nie pasuje do nowego katalogu – popraw najpierw ustawienia domyślne:',
          ...defaultsIssues.filter((i) => i.severity === 'error').map((i) => i.message),
        ],
      });
    // Every ready-made model must be valid too (otherwise a customer would start from an error).
    const presetIssues = catalog.presets.flatMap((p) =>
      validateConfig(p.config, catalog, 'pl')
        .filter((i) => i.severity === 'error')
        .map((i) => `presets.${p.id}: ${i.message}`),
    );
    if (presetIssues.length > 0)
      return reply.code(400).send({ error: 'invalid', issues: presetIssues });
    await db
      .update(catalogs)
      .set({ data: catalog, updatedAt: new Date() })
      .where(eq(catalogs.tenantId, t.id));
    return { ok: true };
  });

  app.put('/api/panel/admin/tenants/:slug/prices', opts, async (req, reply) => {
    const t = await findTenantBySlug(db, slugOf(req));
    if (!t) return reply.code(404).send({ error: 'not_found' });
    const body = z.object({ priceList: priceListSchema }).safeParse(req.body);
    if (!body.success)
      return reply.code(400).send({ error: 'invalid', issues: issues(body.error) });
    await db
      .insert(priceLists)
      .values({ tenantId: t.id, data: body.data.priceList })
      .onConflictDoUpdate({
        target: priceLists.tenantId,
        set: { data: body.data.priceList, updatedAt: new Date() },
      });
    return { ok: true };
  });

  app.post('/api/panel/admin/tenants/:slug/users', opts, async (req, reply) => {
    const t = await findTenantBySlug(db, slugOf(req));
    if (!t) return reply.code(404).send({ error: 'not_found' });
    const body = z
      .object({
        email: z.email(),
        name: z.string().trim().max(120).default(''),
        password: z.string().min(12, 'Hasło musi mieć co najmniej 12 znaków').max(200),
        demo: z.boolean().default(false),
      })
      .safeParse(req.body);
    if (!body.success)
      return reply.code(400).send({ error: 'invalid', issues: issues(body.error) });
    const { demo: isDemo, ...account } = body.data;
    const role = isDemo ? 'demo' : 'producer';
    const [existing] = await db
      .select({ tenantId: users.tenantId, role: users.role })
      .from(users)
      .where(eq(sql`lower(${users.email})`, body.data.email.toLowerCase()));
    // Adding an existing address only sets a new password; it never changes the account type.
    if (existing && (existing.tenantId !== t.id || existing.role !== role))
      return reply
        .code(409)
        .send({ error: 'exists', issues: ['email: ten adres należy do innego konta'] });
    await upsertUser(db, { ...account, tenantId: t.id, role });
    return reply.code(201).send({ ok: true });
  });

  app.delete('/api/panel/admin/users/:id', opts, async (req, reply) => {
    const id = z.uuid().safeParse((req.params as { id: string }).id);
    if (!id.success) return reply.code(404).send({ error: 'not_found' });
    const own = await db
      .select({ id: sessions.id })
      .from(sessions)
      .innerJoin(users, and(eq(users.id, sessions.userId), isNotNull(users.tenantId)))
      .where(eq(sessions.userId, id.data));
    await endSessions(
      deps,
      own.map((s) => s.id),
    );
    // Only producer accounts can be removed here; admins are managed from the CLI.
    const r = await db
      .delete(users)
      .where(and(eq(users.id, id.data), isNotNull(users.tenantId)))
      .returning({ id: users.id });
    if (!r[0]) return reply.code(404).send({ error: 'not_found' });
    return { ok: true };
  });
}
