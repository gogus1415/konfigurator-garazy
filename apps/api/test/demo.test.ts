import { existsSync } from 'node:fs';
import path from 'node:path';
import { eq, isNotNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  encodeConfig,
  hasBlockingIssues,
  publicTenantSchema,
  validateConfig,
} from '@garage/shared';
import demo from '@garage/shared/tenants/demo.json';
import { files, inquiries, sessions } from '../src/db/schema';
import { upsertUser } from '../src/db/seed';
import { purgeExpiredSessions } from '../src/routes/panel';
import { setup, teardown, type TestCtx } from './helpers';

const pub = publicTenantSchema.parse(demo);
const PASSWORD = 'bardzo-tajne-haslo-1';
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
/** Inquiries every demo login starts with. */
const SAMPLES = 56;
const H = { 'x-garage': '1' };

interface List {
  items: { id: string; number: string; name: string; status: string }[];
  total: number;
  counts: Record<string, number>;
}

let ctx: TestCtx;
const cookies = (r: { cookies: { name: string; value: string }[] }) =>
  r.cookies.map((c) => `${c.name}=${c.value}`).join('; ');

// Every login comes from a new address, so the login rate limit does not get in the way.
let visitors = 0;
async function login(email: string, cookie = '') {
  const r = await ctx.app.inject({
    method: 'POST',
    url: '/api/panel/auth/login',
    remoteAddress: `10.0.0.${++visitors}`,
    headers: { ...H, cookie },
    payload: { email, password: PASSWORD },
  });
  expect(r.statusCode).toBe(200);
  return cookies(r);
}
async function send(name: string, cookie = '') {
  const r = await ctx.app.inject({
    method: 'POST',
    url: '/api/public/inquiries',
    headers: { cookie },
    payload: {
      tenant: 'demo',
      lang: 'pl',
      contact: {
        name,
        phone: '600 100 200',
        email: `${name.toLowerCase()}@example.test`,
        postalCode: '34-600',
        message: '',
        consent: true,
      },
      config: pub.defaults,
      configCode: encodeConfig(pub.defaults),
      screenshot: PNG,
    },
  });
  expect(r.statusCode).toBe(201);
  return { number: r.json<{ number: string }>().number, cookie: cookies(r) };
}
const call = (
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  cookie: string,
  payload?: object,
) => ctx.app.inject({ method, url, headers: { ...H, cookie }, ...(payload ? { payload } : {}) });
const list = async (cookie: string, qs = '') =>
  (await call('GET', `/api/panel/inquiries${qs}`, cookie)).json<List>();

beforeAll(async () => {
  ctx = await setup({ INQUIRY_RATE_LIMIT: '100' });
  const base = { password: PASSWORD, tenantId: ctx.demoId };
  await upsertUser(ctx.db, {
    ...base,
    email: 'demo@stalgar-demo.test',
    role: 'demo',
    name: 'Demo',
  });
  await upsertUser(ctx.db, { ...base, email: 'biuro@stalgar-demo.test', role: 'producer' });
  await upsertUser(ctx.db, {
    email: 'admin@platforma.test',
    password: PASSWORD,
    tenantId: null,
    role: 'admin',
  });
});
afterAll(() => teardown(ctx));

describe('demo account', () => {
  it('starts with samples in every status, all valid and priced', async () => {
    const c = await login('demo@stalgar-demo.test');
    const l = await list(c);
    expect(l.total).toBe(SAMPLES);
    expect(Object.keys(l.counts).sort()).toEqual(
      ['contacted', 'new', 'ordered', 'quoted', 'rejected'].sort(),
    );
    for (const i of l.items) {
      const d = (await call('GET', `/api/panel/inquiries/${i.id}`, c)).json();
      expect(d.price.final).toBeGreaterThan(0);
      expect(hasBlockingIssues(validateConfig(d.inquiry.config, pub.catalog, 'pl'))).toBe(false);
      const last = d.events.filter((e: { type: string }) => e.type === 'status').at(-1);
      expect(last?.data.to ?? 'new').toBe(i.status);
    }
  });

  it('never shows real inquiries to demo visitors, on any route', async () => {
    const sent = await send('Prawdziwa');
    const producer = await login('biuro@stalgar-demo.test');
    const real = (await list(producer)).items.find((i) => i.number === sent.number)!;
    const c = await login('demo@stalgar-demo.test');
    expect((await list(c)).items.some((i) => i.name === 'Prawdziwa')).toBe(false);
    expect((await list(c, '?q=Prawdziwa')).total).toBe(0);
    expect((await call('GET', '/api/panel/inquiries.csv', c)).body).not.toContain('Prawdziwa');
    const [f] = await ctx.db.select().from(files).where(eq(files.inquiryId, real.id));
    const u = `/api/panel/inquiries/${real.id}`;
    for (const r of [
      await call('GET', u, c),
      await call('GET', `${u}/export`, c),
      await call('GET', `${u}/files/${f!.id}`, c),
      await call('PATCH', `${u}/status`, c, { status: 'rejected' }),
      await call('POST', `${u}/notes`, c, { text: 'x' }),
      await call('DELETE', u, c),
    ])
      expect(r.statusCode).toBe(404);
    expect((await call('GET', '/api/panel/admin/tenants', c)).statusCode).toBe(403);
  });

  it('keeps visitors apart and samples out of the real panel', async () => {
    const a = await login('demo@stalgar-demo.test');
    const b = await login('demo@stalgar-demo.test');
    const id = (await list(a)).items[0]!.id;
    expect((await call('GET', `/api/panel/inquiries/${id}`, b)).statusCode).toBe(404);
    expect((await call('DELETE', `/api/panel/inquiries/${id}`, a)).statusCode).toBe(200);
    expect((await list(a)).total).toBe(SAMPLES - 1);
    expect((await list(b)).total).toBe(SAMPLES);
    const real = await list(await login('biuro@stalgar-demo.test'));
    expect(real.items.some((i) => i.number.includes('DEMO'))).toBe(false);
    const admin = await login('admin@platforma.test');
    const t = (await call('GET', '/api/panel/admin/tenants', admin)).json();
    expect(t.items[0].inquiries).toBe(real.total);
  });

  it('shows an inquiry sent before logging in, only in the same browser', async () => {
    const sent = await send('Wczesniejsza');
    const own = await login('demo@stalgar-demo.test', sent.cookie);
    const row = (await list(own)).items[0]!;
    expect(row).toMatchObject({ number: sent.number, name: 'Wczesniejsza', status: 'new' });
    const d = (await call('GET', `/api/panel/inquiries/${row.id}`, own)).json();
    const img = await call('GET', `/api/panel/inquiries/${row.id}/files/${d.files[0].id}`, own);
    expect(img.headers['content-type']).toBe('image/png');
    const other = await list(await login('demo@stalgar-demo.test'));
    expect(other.items.some((i) => i.name === 'Wczesniejsza')).toBe(false);
  });

  it('shows an inquiry sent while logged in, and one from another device by number and e-mail', async () => {
    const c = await login('demo@stalgar-demo.test');
    const now = await send('Zalogowana', c);
    expect((await list(c)).items[0]!.number).toBe(now.number);

    const phone = await send('Telefon');
    const url = '/api/panel/demo/own-inquiry';
    const wrong = await call('POST', url, c, { number: phone.number, email: 'inny@example.test' });
    expect(wrong.statusCode).toBe(404);
    const body = { number: phone.number.toLowerCase(), email: 'Telefon@example.test' };
    const ok = await call('POST', url, c, body);
    expect(ok.statusCode).toBe(200);
    // Asking twice opens the same copy.
    expect((await call('POST', url, c, body)).json()).toEqual(ok.json());
    const producer = await login('biuro@stalgar-demo.test');
    expect((await call('POST', url, producer, body)).statusCode).toBe(403);

    // Deleting the original removes the copy as well.
    const orig = (await list(producer, '?q=Telefon')).items[0]!;
    await call('DELETE', `/api/panel/inquiries/${orig.id}`, producer);
    expect((await list(c, '?q=Telefon')).total).toBe(0);
  });

  it('removes the copy with its files on logout and expiry, keeping the original', async () => {
    const count = async () =>
      (await ctx.db.select().from(inquiries).where(isNotNull(inquiries.demoSession))).length;
    const sent = await send('Sprzatana');
    const c = await login('demo@stalgar-demo.test', sent.cookie);
    const id = (await list(c)).items[0]!.id;
    const [copy] = await ctx.db.select().from(files).where(eq(files.inquiryId, id));
    const abs = path.join(ctx.uploadDir, copy!.path);
    expect(existsSync(abs)).toBe(true);
    await call('POST', '/api/panel/auth/logout', c);
    expect(existsSync(abs)).toBe(false);
    const producer = await login('biuro@stalgar-demo.test');
    const orig = (await list(producer, '?q=Sprzatana')).items[0]!;
    const d = (await call('GET', `/api/panel/inquiries/${orig.id}`, producer)).json();
    const img = await call(
      'GET',
      `/api/panel/inquiries/${orig.id}/files/${d.files[0].id}`,
      producer,
    );
    expect(img.statusCode).toBe(200);

    expect(await count()).toBeGreaterThan(0);
    await ctx.db.update(sessions).set({ expiresAt: new Date(0) });
    await purgeExpiredSessions({ ...ctx, env: { UPLOAD_DIR: ctx.uploadDir } } as never);
    expect(await count()).toBe(0);
  });

  it('cannot have its password reset, and is created from the admin panel', async () => {
    const before = ctx.mailer.sent.length;
    await call('POST', '/api/panel/auth/reset-request', '', { email: 'demo@stalgar-demo.test' });
    expect(ctx.mailer.sent.length).toBe(before);

    const admin = await login('admin@platforma.test');
    const users = '/api/panel/admin/tenants/demo/users';
    const add = (email: string, isDemo: boolean) =>
      call('POST', users, admin, { email, password: PASSWORD, demo: isDemo });
    expect((await add('pokaz@stalgar-demo.test', true)).statusCode).toBe(201);
    expect((await list(await login('pokaz@stalgar-demo.test'))).total).toBe(SAMPLES);
    // An existing account never changes its type.
    expect((await add('pokaz@stalgar-demo.test', false)).statusCode).toBe(409);
    expect((await add('biuro@stalgar-demo.test', true)).statusCode).toBe(409);
  });
});
