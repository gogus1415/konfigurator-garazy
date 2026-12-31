import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inquiries, leads, sessions, users } from '../src/db/schema';
import { upsertUser } from '../src/db/seed';
import { purgeLeads } from '../src/routes/site';
import { setup, teardown, type TestCtx } from './helpers';

const H = { 'x-garage': '1' };
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const LEAD = { name: 'Jan Próbny', phone: '600 100 200', kind: 'online', day: '2027-01-11' };

let ctx: TestCtx;
let ip = 0;
const call = (
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  cookie = '',
  payload?: object,
) =>
  ctx.app.inject({
    method,
    url,
    remoteAddress: `10.1.0.${++ip}`,
    headers: { ...H, cookie },
    ...(payload ? { payload } : {}),
  });
const cookies = (r: { cookies: { name: string; value: string }[] }) =>
  r.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
const login = async (email: string) => {
  const r = await call('POST', '/api/panel/auth/login', '', { email, password: 'haslo' });
  expect(r.statusCode).toBe(200);
  return cookies(r);
};
const page = async () => (await ctx.app.inject('/dla-firm')).body;

beforeAll(async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'garage-static-'));
  for (const d of ['configurator', 'panel', 'site']) await mkdir(path.join(dir, d));
  await writeFile(path.join(dir, 'configurator/index.html'), 'k');
  await writeFile(path.join(dir, 'panel/index.html'), 'p');
  await writeFile(
    path.join(dir, 'site/index.html'),
    '<script id="site-data" type="application/json">{}</script>',
  );
  ctx = await setup({ STATIC_DIR: dir });
  await upsertUser(ctx.db, {
    email: 'admin@example.test',
    password: 'haslo',
    tenantId: null,
    role: 'admin',
  });
  await upsertUser(ctx.db, {
    email: 'biuro@example.test',
    password: 'haslo',
    tenantId: ctx.demoId,
    role: 'producer',
  });
});
afterAll(async () => teardown(ctx));

describe('page for companies', () => {
  it('carries the phone and prices, and hides prices completely when switched off', async () => {
    const r = await ctx.app.inject('/dla-firm');
    expect(r.headers['content-security-policy']).toBe("frame-ancestors 'none'");
    expect(r.body).toContain('"setup":300');
    expect(r.body).toContain('"monthly":400');

    const admin = await login('admin@example.test');
    const now = (await call('GET', '/api/panel/admin/site', admin)).json();
    const next = {
      ...now,
      company: '</script><b>$& firma',
      pricing: { ...now.pricing, visible: false, monthly: 987 },
    };
    expect((await call('PUT', '/api/panel/admin/site', admin, next)).statusCode).toBe(200);
    const body = await page();
    expect(body).toContain('"pricing":null');
    expect(body).not.toContain('987');
    expect(body).toContain('\\u003c/script>\\u003cb>$& firma');
    const bad = await call('PUT', '/api/panel/admin/site', admin, { ...now, phone: 'javascript' });
    expect(bad.statusCode).toBe(400);
    await call('PUT', '/api/panel/admin/site', admin, now);
  });

  it('stores requests for a call; only the platform owner sees them', async () => {
    const sent = await call('POST', '/api/public/leads', '', {
      ...LEAD,
      email: 'jan@firma.test',
      consent: true,
      emailConsent: true,
    });
    expect(sent.statusCode).toBe(201);
    const bot = await call('POST', '/api/public/leads', '', { ...LEAD, website: 'spam' });
    expect(bot.statusCode).toBe(201);
    const short = await call('POST', '/api/public/leads', '', { ...LEAD, phone: '123' });
    expect(short.json().fields).toEqual(['phone']);

    const noAddress = await call('POST', '/api/public/leads', '', { ...LEAD, emailConsent: true });
    expect(noAddress.json().fields).toEqual(['email']);

    const producer = await login('biuro@example.test');
    expect((await call('GET', '/api/panel/admin/leads', producer)).statusCode).toBe(403);
    expect((await call('GET', '/api/panel/admin/leads')).statusCode).toBe(401);
    expect((await call('GET', '/api/panel/admin/site', producer)).statusCode).toBe(403);

    const admin = await login('admin@example.test');
    const open = async () =>
      (await call('GET', '/api/panel/admin/leads/count', admin)).json<{ open: number }>().open;
    const { items } = (await call('GET', '/api/panel/admin/leads', admin)).json();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ ...LEAD, part: 'any', doneAt: null });
    expect(items[0].consent).toContain('Softberry Dawid Janus zadzwonił');
    expect(items[0]).toMatchObject({
      email: 'jan@firma.test',
      emailConsent:
        'Zgadzam się na przesłanie oferty konfiguratora na podany adres e-mail. Zgodę mogę wycofać w każdej chwili.',
    });
    expect(await open()).toBe(1);
    const url = `/api/panel/admin/leads/${items[0].id}`;
    expect((await call('PATCH', url, admin, { done: true })).statusCode).toBe(200);
    expect(await open()).toBe(0);
    expect((await call('DELETE', url, admin)).statusCode).toBe(200);
    expect((await call('DELETE', url, admin)).statusCode).toBe(404);
  });

  it('shows the AR film only once the platform owner adds one', async () => {
    const url = '/api/panel/admin/site/film';
    const mp4 = Buffer.from('\0\0\0\x18ftypmp42 film na próbę', 'latin1');
    const put = (cookie: string, body: Buffer) =>
      ctx.app.inject({
        method: 'PUT',
        url,
        headers: { ...H, cookie, 'content-type': 'video/mp4' },
        payload: body,
      });
    expect(await page()).toContain('"film":null');
    expect((await put(await login('biuro@example.test'), mp4)).statusCode).toBe(403);
    const admin = await login('admin@example.test');
    expect((await put(admin, Buffer.from('to nie jest film mp4'))).statusCode).toBe(400);
    const film = (await put(admin, mp4)).json<{ url: string }>().url;
    expect(await page()).toContain(`"film":"${film}"`);
    const part = await ctx.app.inject({ url: film, headers: { range: 'bytes=4-7' } });
    expect(part.statusCode).toBe(206);
    expect(part.headers['content-type']).toBe('video/mp4');
    expect(part.body).toBe('ftyp');
    expect((await call('DELETE', url, admin)).statusCode).toBe(200);
    expect(await page()).toContain('"film":null');
    expect((await ctx.app.inject(film)).statusCode).toBe(404);
  });

  it('deletes old requests', async () => {
    await call('POST', '/api/public/leads', '', LEAD);
    await call('POST', '/api/public/leads', '', { ...LEAD, name: 'Stary Wpis' });
    await ctx.db
      .update(leads)
      .set({ createdAt: sql`now() - interval '13 months'` })
      .where(eq(leads.name, 'Stary Wpis'));
    await purgeLeads(ctx.db);
    expect((await ctx.db.select().from(leads)).map((l) => l.name)).toEqual(['Jan Próbny']);
    const [plain] = await ctx.db.select().from(leads);
    expect(plain).toMatchObject({ email: '', consent: null, emailConsent: null });
  });
});

describe('one-click demo login', () => {
  it('needs no password, brings own branding and never mixes visitors', async () => {
    const r = await call('POST', '/api/panel/auth/demo', '', {
      name: 'Garaże Próba',
      accent: '#13447C',
      logo: PNG,
    });
    expect(r.statusCode).toBe(200);
    const a = cookies(r);
    const me = (await call('GET', '/api/panel/auth/me', a)).json();
    expect(me.user.role).toBe('demo');
    expect(me.tenant.name).toBe('Garaże Próba');
    const theme = (await call('GET', '/api/panel/tenant', a)).json().theme;
    expect(theme.accent).toBe('#13447C');
    expect(theme.logo.url).toMatch(/^data:image\/png/);

    const b = cookies(await call('POST', '/api/panel/auth/demo'));
    const other = (await call('GET', '/api/panel/auth/me', b)).json();
    expect(other.tenant.name).toBe('Twoja Firma – demo');
    expect((await call('GET', '/api/panel/admin/tenants', a)).statusCode).toBe(403);
    const pub = (await ctx.app.inject('/api/public/tenants/demo')).json();
    expect(pub.theme.brandName).toBe('Twoja Firma – demo');
    expect(pub.theme.accent).toBe('#D9480F');
  });

  it('continues the same visit on return', async () => {
    const c = cookies(await call('POST', '/api/panel/auth/demo'));
    const count = async () => ({
      sessions: await ctx.db.$count(sessions),
      inquiries: await ctx.db.$count(inquiries),
    });
    const before = await count();
    const again = await call('POST', '/api/panel/auth/demo', c, { name: 'Po powrocie' });
    expect(again.cookies).toEqual([]);
    expect(await count()).toEqual(before);
    expect((await call('GET', '/api/panel/auth/me', c)).json().tenant.name).toBe('Po powrocie');
    expect(await ctx.db.$count(users, eq(users.role, 'demo'))).toBe(1);
  });

  it('cannot be entered with a password until the owner sets one', async () => {
    for (const password of ['!', '']) {
      const r = await call('POST', '/api/panel/auth/login', '', {
        email: 'demo@zlozgaraz.pl',
        password,
      });
      expect(r.statusCode).toBe(401);
    }
  });

  it('requires the anti-CSRF header', async () => {
    const r = await ctx.app.inject({ method: 'POST', url: '/api/panel/auth/demo' });
    expect(r.statusCode).toBe(403);
  });
});
