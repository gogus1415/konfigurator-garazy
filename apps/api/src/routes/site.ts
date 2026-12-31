import { desc, eq, isNull, count, lt, sql } from 'drizzle-orm';
import { mkdir } from 'node:fs/promises';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  callConsentText,
  EMAIL_CONSENT_TEXT,
  leadInputSchema,
  siteSettingsSchema,
  type SiteSettings,
} from '@garage/shared';
import type { AppDeps } from '../app';
import type { Db } from '../db/client';
import { leads, siteSettings } from '../db/schema';
import {
  FILM_MAX_BYTES,
  FILM_MIME,
  FILM_PREFIX,
  filmDir,
  filmUrl,
  isMp4,
  removeFilm,
  storeFilm,
} from '../lib/film';
import { requireAdmin } from './admin';

/** Promised in the note under the form on the page for companies. */
export const LEAD_RETENTION_MONTHS = 12;

export async function loadSiteSettings(db: Db): Promise<SiteSettings> {
  const [row] = await db.select().from(siteSettings).where(eq(siteSettings.id, 1)).limit(1);
  return siteSettingsSchema.parse(row?.data ?? {});
}

/** What the public page may know: hidden prices must not be readable in its source either. */
export function publicSite(s: SiteSettings, film: string | null = null) {
  const { visible, ...pricing } = s.pricing;
  return {
    phone: s.phone,
    hours: s.hours,
    company: s.company,
    film,
    pricing: visible && pricing.monthly !== null ? pricing : null,
  };
}
export type PublicSite = ReturnType<typeof publicSite>;

export async function purgeLeads(db: Db): Promise<void> {
  await db
    .delete(leads)
    .where(lt(leads.createdAt, sql`now() - make_interval(months => ${LEAD_RETENTION_MONTHS})`));
}

export async function siteRoutes(app: FastifyInstance, deps: AppDeps) {
  const { db } = deps;

  app.post(
    '/api/public/leads',
    { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } },
    async (req, reply) => {
      const raw = req.body as Record<string, unknown> | null;
      // Honeypot: bots get a normal answer, nothing is stored.
      if (raw && typeof raw.website === 'string' && raw.website.length > 0) {
        req.log.info('honeypot triggered');
        return reply.code(201).send({ ok: true });
      }
      const p = leadInputSchema.safeParse(raw);
      if (!p.success)
        return reply
          .code(400)
          .send({ error: 'invalid', fields: p.error.issues.map((i) => i.path.join('.')) });
      const { company } = await loadSiteSettings(db);
      await db.insert(leads).values({
        ...p.data,
        day: p.data.day || null,
        consent: p.data.consent ? callConsentText(company) : null,
        emailConsent: p.data.emailConsent ? EMAIL_CONSENT_TEXT : null,
      });
      return reply.code(201).send({ ok: true });
    },
  );

  const opts = { preHandler: requireAdmin };
  const idOf = (params: unknown) => z.object({ id: z.uuid() }).safeParse(params);

  app.get('/api/panel/admin/leads', opts, async () => ({
    items: await db
      .select()
      .from(leads)
      .orderBy(sql`${leads.doneAt} is not null`, desc(leads.createdAt))
      .limit(500),
  }));

  app.get('/api/panel/admin/leads/count', opts, async () => {
    const [r] = await db.select({ n: count() }).from(leads).where(isNull(leads.doneAt));
    return { open: r?.n ?? 0 };
  });

  app.patch('/api/panel/admin/leads/:id', opts, async (req, reply) => {
    const id = idOf(req.params);
    const body = z.object({ done: z.boolean() }).safeParse(req.body);
    if (!id.success || !body.success) return reply.code(400).send({ error: 'invalid' });
    const r = await db
      .update(leads)
      .set({ doneAt: body.data.done ? new Date() : null })
      .where(eq(leads.id, id.data.id))
      .returning({ id: leads.id });
    return r[0] ? { ok: true } : reply.code(404).send({ error: 'not_found' });
  });

  app.delete('/api/panel/admin/leads/:id', opts, async (req, reply) => {
    const id = idOf(req.params);
    if (!id.success) return reply.code(400).send({ error: 'invalid' });
    const r = await db.delete(leads).where(eq(leads.id, id.data.id)).returning({ id: leads.id });
    return r[0] ? { ok: true } : reply.code(404).send({ error: 'not_found' });
  });

  // Range requests, which iPhones need to play a film, are handled by the static plugin.
  const { UPLOAD_DIR } = deps.env;
  await mkdir(filmDir(UPLOAD_DIR), { recursive: true });
  await app.register(fastifyStatic, {
    root: filmDir(UPLOAD_DIR),
    prefix: FILM_PREFIX,
    index: false,
    decorateReply: false,
    maxAge: '365d',
    immutable: true,
  });
  app.addContentTypeParser(FILM_MIME, { parseAs: 'buffer' }, (_req, body, done) =>
    done(null, body),
  );

  app.get('/api/panel/admin/site/film', opts, async () => ({ url: await filmUrl(UPLOAD_DIR) }));

  app.put(
    '/api/panel/admin/site/film',
    { ...opts, bodyLimit: FILM_MAX_BYTES },
    async (req, reply) => {
      if (!Buffer.isBuffer(req.body) || !isMp4(req.body))
        return reply.code(400).send({ error: 'invalid' });
      await storeFilm(req.body, UPLOAD_DIR);
      return { url: await filmUrl(UPLOAD_DIR) };
    },
  );

  app.delete('/api/panel/admin/site/film', opts, async () => {
    await removeFilm(UPLOAD_DIR);
    return { url: null };
  });

  app.get('/api/panel/admin/site', opts, async () => loadSiteSettings(db));

  app.put('/api/panel/admin/site', opts, async (req, reply) => {
    const p = siteSettingsSchema.safeParse(req.body);
    if (!p.success)
      return reply.code(400).send({
        error: 'invalid',
        issues: p.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
    await db
      .insert(siteSettings)
      .values({ id: 1, data: p.data })
      .onConflictDoUpdate({
        target: siteSettings.id,
        set: { data: p.data, updatedAt: new Date() },
      });
    return p.data;
  });
}
