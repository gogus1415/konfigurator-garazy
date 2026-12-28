import { readFile } from 'node:fs/promises';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { publicRange } from '@garage/pricing';
import {
  garageConfigSchema,
  hasBlockingIssues,
  inquiryInputSchema,
  tenantSlugSchema,
  validateConfig,
} from '@garage/shared';
import { shortConfigs } from '../db/schema';
import {
  AR_MODEL_MAX_BYTES,
  AR_MODEL_MIME,
  findArModel,
  isSelfContainedGlb,
  storeArModel,
} from '../lib/ar-models';
import { rememberForDemo } from '../lib/demo';
import { createInquiry } from '../lib/inquiries';
import { findTenantById, findTenantBySlug, priceListFor, toPublicTenant } from '../lib/tenants';
import { shortCode } from '../lib/tokens';
import type { AppDeps } from '../app';

const slugParams = z.object({ slug: tenantSlugSchema });
const configBody = z.object({ config: garageConfigSchema });

export async function publicRoutes(app: FastifyInstance, deps: AppDeps) {
  const { db } = deps;

  async function activeTenant(slug: unknown) {
    const p = slugParams.safeParse({ slug });
    if (!p.success) return null;
    const t = await findTenantBySlug(db, p.data.slug);
    return t?.active ? t : null;
  }

  app.get('/api/public/tenants/:slug', async (req, reply) => {
    const t = await activeTenant((req.params as { slug: string }).slug);
    if (!t) return reply.code(404).send({ error: 'not_found' });
    reply.header('cache-control', 'public, max-age=60');
    return toPublicTenant(t);
  });

  app.post('/api/public/tenants/:slug/estimate', async (req, reply) => {
    const t = await activeTenant((req.params as { slug: string }).slug);
    if (!t) return reply.code(404).send({ error: 'not_found' });
    const body = configBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    if (!t.catalog.priceRange.enabled) return null;
    const pl = await priceListFor(db, t.id);
    if (!pl) return null;
    return publicRange(body.data.config, pl, t.catalog);
  });

  app.post('/api/public/tenants/:slug/configs', async (req, reply) => {
    const t = await activeTenant((req.params as { slug: string }).slug);
    if (!t) return reply.code(404).send({ error: 'not_found' });
    const body = configBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = shortCode();
      const r = await db
        .insert(shortConfigs)
        .values({ code, tenantId: t.id, config: body.data.config })
        .onConflictDoNothing()
        .returning({ code: shortConfigs.code });
      if (r[0]) return { code: r[0].code };
    }
    return reply.code(500).send({ error: 'code_collision' });
  });

  app.get('/api/public/configs/:code', async (req, reply) => {
    const code = (req.params as { code: string }).code;
    if (!/^[A-Za-z0-9]{4,16}$/.test(code)) return reply.code(404).send({ error: 'not_found' });
    const [row] = await db.select().from(shortConfigs).where(eq(shortConfigs.code, code)).limit(1);
    if (!row) return reply.code(404).send({ error: 'not_found' });
    const t = await findTenantById(db, row.tenantId);
    return { tenant: t?.slug ?? null, config: row.config };
  });

  // Android Scene Viewer: the browser uploads the exported GLB and gets a temporary public URL.
  app.addContentTypeParser(AR_MODEL_MIME, { parseAs: 'buffer' }, (_req, body, done) =>
    done(null, body),
  );

  app.post(
    '/api/public/tenants/:slug/ar-models',
    {
      bodyLimit: AR_MODEL_MAX_BYTES,
      config: {
        rateLimit: { max: deps.env.AR_MODEL_RATE_LIMIT, timeWindow: '1 hour' },
      },
    },
    async (req, reply) => {
      const t = await activeTenant((req.params as { slug: string }).slug);
      if (!t) return reply.code(404).send({ error: 'not_found' });
      if (!Buffer.isBuffer(req.body) || !isSelfContainedGlb(req.body))
        return reply.code(400).send({ error: 'invalid' });
      const name = await storeArModel(req.body, deps.env.UPLOAD_DIR);
      if (!name) return reply.code(503).send({ error: 'storage_full' });
      return reply.code(201).send({ path: `/api/public/ar-models/${name}` });
    },
  );

  app.get('/api/public/ar-models/:name', async (req, reply) => {
    const file = await findArModel((req.params as { name: string }).name, deps.env.UPLOAD_DIR);
    const body = file && (await readFile(file).catch(() => null));
    if (!body) return reply.code(404).send({ error: 'not_found' });
    return reply
      .header('content-type', AR_MODEL_MIME)
      .header('cache-control', 'public, max-age=3600')
      .header('x-robots-tag', 'noindex')
      .send(body);
  });

  app.post(
    '/api/public/inquiries',
    {
      bodyLimit: 20 * 1024 * 1024,
      config: {
        rateLimit: { max: deps.env.INQUIRY_RATE_LIMIT, timeWindow: '1 hour' },
      },
    },
    async (req, reply) => {
      const raw = req.body as Record<string, unknown> | null;
      // Honeypot: bots get a normal-looking answer, nothing is stored or sent.
      if (raw && typeof raw.website === 'string' && raw.website.length > 0) {
        req.log.info('honeypot triggered');
        return { number: 'Z-0000' };
      }
      const parsed = inquiryInputSchema.safeParse(raw);
      if (!parsed.success)
        return reply.code(400).send({
          error: 'invalid',
          fields: parsed.error.issues.map((i) => i.path.join('.')),
        });
      const input = parsed.data;
      const t = await activeTenant(input.tenant);
      if (!t) return reply.code(404).send({ error: 'not_found' });
      const issues = validateConfig(input.config, t.catalog, input.lang);
      if (hasBlockingIssues(issues))
        return reply.code(422).send({
          error: 'invalid_config',
          issues: issues.filter((i) => i.severity === 'error').map((i) => i.message),
        });
      const created = await createInquiry(
        {
          db,
          uploadDir: deps.env.UPLOAD_DIR,
          panelUrl: deps.env.PANEL_URL ?? `${deps.env.PUBLIC_URL}/panel`,
          mailer: deps.mailer,
          sms: deps.sms,
          log: req.log,
        },
        t,
        input,
      );
      // A failure here only affects the demo account, never the customer's submission.
      await rememberForDemo(deps, req, reply, t.id, created.id).catch((err: unknown) =>
        req.log.error({ err }, 'demo copy failed'),
      );
      return reply.code(201).send({ number: created.number });
    },
  );
}
