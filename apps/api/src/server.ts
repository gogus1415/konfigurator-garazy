import { buildApp } from './app';
import { createDb } from './db/client';
import { loadEnv } from './env';
import { purgeArModels } from './lib/ar-models';
import { createMailer, noopSms } from './lib/notify';
import { ensureDemoUser } from './lib/demo';
import { applyRetention, purgeExpiredSessions } from './routes/panel';
import { purgeLeads } from './routes/site';

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
const mailer = createMailer(env, (m) => console.warn(m));
const app = await buildApp({ env, db, mailer, sms: noopSms });

const close = async () => {
  await app.close();
  await db.$client.end();
  process.exit(0);
};
process.on('SIGTERM', () => void close());
process.on('SIGINT', () => void close());

const deps = { env, db, mailer, sms: noopSms };
const retention = () =>
  applyRetention(deps)
    .then((n) => n && app.log.info(`retencja: usunięto ${n} zapytań`))
    .catch((err: unknown) => app.log.error({ err }, 'retention failed'));
void retention();
setInterval(() => void retention(), 6 * 3600_000).unref();

const purgeOldLeads = () =>
  purgeLeads(db).catch((err: unknown) => app.log.error({ err }, 'lead cleanup failed'));
void purgeOldLeads();
setInterval(() => void purgeOldLeads(), 6 * 3600_000).unref();

// Must exist before the first visitor: inquiries sent earlier are matched to their demo login.
await ensureDemoUser(db).catch((err: unknown) => app.log.error({ err }, 'demo account not ready'));

const purgeAr = () =>
  purgeArModels(env.UPLOAD_DIR).catch((err: unknown) =>
    app.log.error({ err }, 'AR model cleanup failed'),
  );
void purgeAr();
setInterval(() => void purgeAr(), 3600_000).unref();

const purgeSessions = () =>
  purgeExpiredSessions(deps).catch((err: unknown) =>
    app.log.error({ err }, 'session cleanup failed'),
  );
void purgeSessions();
setInterval(() => void purgeSessions(), 3600_000).unref();

await app.listen({ host: env.HOST, port: env.PORT });
