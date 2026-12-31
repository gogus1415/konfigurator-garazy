import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { tenantSlugSchema } from '@garage/shared';
import type { AppDeps } from '../app';
import { findTenantBySlug } from '../lib/tenants';
import { filmUrl } from '../lib/film';
import { loadSiteSettings, publicSite } from './site';

/** Settings placeholder in the page for companies. */
const SITE_DATA = /(<script id="site-data" type="application\/json">)[^<]*<\/script>/;

/** Only scheme://host[:port] values are allowed into the CSP header. */
export function frameAncestors(origins: string[]): string {
  const safe = origins.filter((o) => /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(o));
  return ["'self'", ...safe].join(' ');
}

/**
 * Serves the built configurator (/), panel (/panel/) and embed.js from STATIC_DIR.
 * The configurator's HTML gets `frame-ancestors` from the tenant's allowed domains.
 */
export async function webRoutes(app: FastifyInstance, deps: AppDeps) {
  const dir = deps.env.STATIC_DIR;
  if (!dir) return;
  const configuratorDir = path.resolve(dir, 'configurator');
  const panelDir = path.resolve(dir, 'panel');
  const embedFile = path.resolve(dir, 'embed.js');
  if (!existsSync(configuratorDir) || !existsSync(panelDir)) {
    app.log.warn(
      `STATIC_DIR ${dir} nie zawiera configurator/ i panel/ – pliki statyczne wyłączone`,
    );
    return;
  }
  const configuratorHtml = await readFile(path.join(configuratorDir, 'index.html'), 'utf8');
  const panelHtml = await readFile(path.join(panelDir, 'index.html'), 'utf8');

  const html = (reply: FastifyReply, body: string, ancestors: string) =>
    reply
      .header('content-type', 'text/html; charset=utf-8')
      .header('cache-control', 'no-cache')
      .header('content-security-policy', `frame-ancestors ${ancestors}`)
      .send(body);

  // Page for companies (/dla-firm); older static bundles do not have it.
  const siteDir = path.resolve(dir, 'site');
  if (existsSync(siteDir)) {
    const siteHtml = await readFile(path.join(siteDir, 'index.html'), 'utf8');
    await app.register(fastifyStatic, {
      root: siteDir,
      prefix: '/dla-firm/',
      index: false,
      wildcard: false,
      decorateReply: false,
      maxAge: '365d',
      immutable: true,
    });
    app.get('/dla-firm/', async (_req, reply) => reply.redirect('/dla-firm'));
    app.get('/dla-firm', async (_req, reply) => {
      const data = JSON.stringify(
        publicSite(await loadSiteSettings(deps.db), await filmUrl(deps.env.UPLOAD_DIR)),
      );
      const body = siteHtml.replace(SITE_DATA, (_m, open: string) => {
        return `${open}${data.replace(/</g, '\\u003c')}</script>`;
      });
      return html(reply, body, "'none'");
    });
  }

  await app.register(fastifyStatic, {
    root: configuratorDir,
    prefix: '/',
    index: false,
    wildcard: false,
    maxAge: '365d',
    immutable: true,
  });
  await app.register(fastifyStatic, {
    root: panelDir,
    prefix: '/panel/',
    index: false,
    wildcard: false,
    decorateReply: false,
    maxAge: '365d',
    immutable: true,
  });

  app.get('/embed.js', async (_req, reply) => {
    const body = await readFile(embedFile, 'utf8');
    return reply
      .header('content-type', 'text/javascript; charset=utf-8')
      .header('cache-control', 'public, max-age=3600')
      .header('access-control-allow-origin', '*')
      .send(body);
  });

  app.get('/panel', async (_req, reply) => reply.redirect('/panel/'));
  app.get('/panel/', async (_req, reply) => html(reply, panelHtml, "'none'"));

  app.get('/', async (req, reply) => {
    const q = req.query as { tenant?: string };
    const slug = tenantSlugSchema.safeParse(q.tenant ?? 'demo');
    const t = slug.success ? await findTenantBySlug(deps.db, slug.data) : null;
    return html(reply, configuratorHtml, frameAncestors(t?.allowedOrigins ?? []));
  });
}
