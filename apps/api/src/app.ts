import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { sql } from 'drizzle-orm';
import type { Db } from './db/client';
import type { Env } from './env';
import type { Mailer, SmsSender } from './lib/notify';
import { adminRoutes } from './routes/admin';
import { customerRoutes } from './routes/customers';
import { panelRoutes } from './routes/panel';
import { quoteRoutes } from './routes/quotes';
import { statsRoutes } from './routes/stats';
import { publicRoutes } from './routes/public';
import { siteRoutes } from './routes/site';
import { webRoutes } from './routes/web';

export interface AppDeps {
  env: Env;
  db: Db;
  mailer: Mailer;
  sms: SmsSender;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      deps.env.NODE_ENV === 'test'
        ? false
        : { level: 'info', redact: ['req.headers.cookie', 'req.headers.authorization'] },
    trustProxy: deps.env.TRUST_PROXY,
    bodyLimit: 1024 * 1024,
  });

  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  app.addHook('onSend', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'strict-origin-when-cross-origin');
  });

  app.setErrorHandler((err, req, reply) => {
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) req.log.error({ err }, 'request failed');
    void reply
      .code(status)
      .send({ error: status >= 500 ? 'server_error' : (err as Error).message });
  });

  app.get('/api/health', async () => {
    await deps.db.execute(sql`select 1`);
    return { ok: true };
  });

  await publicRoutes(app, deps);
  await panelRoutes(app, deps);
  await quoteRoutes(app, deps);
  await customerRoutes(app, deps);
  await statsRoutes(app, deps);
  await adminRoutes(app, deps);
  await siteRoutes(app, deps);
  await webRoutes(app, deps);
  return app;
}
