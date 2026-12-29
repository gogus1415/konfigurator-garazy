import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { encodeConfig, publicTenantSchema } from '@garage/shared';
import demo from '@garage/shared/tenants/demo.json';
import { quotes, tenants } from '../src/db/schema';
import { upsertUser } from '../src/db/seed';
import { setup, teardown, type TestCtx } from './helpers';

const pub = publicTenantSchema.parse(demo);
const PASSWORD = 'bardzo-tajne-haslo-1';
const H = { 'x-garage': '1' };

interface Stats {
  buckets: { start: string; inquiries: number; quotes: number; orders: number }[];
  totals: Record<string, number>;
  previous: Record<string, number>;
  inquiryCounts: Record<string, number>;
  quoteCounts: Record<string, number>;
}
let ctx: TestCtx;
let visitors = 0;
async function login(email: string) {
  const r = await ctx.app.inject({
    method: 'POST',
    url: '/api/panel/auth/login',
    remoteAddress: `10.2.0.${++visitors}`,
    headers: H,
    payload: { email, password: PASSWORD },
  });
  return r.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}
const call = (method: 'GET' | 'POST' | 'PATCH', url: string, cookie: string, payload?: object) =>
  ctx.app.inject({
    method,
    url: `/api/panel${url}`,
    headers: { ...H, cookie },
    ...(payload ? { payload } : {}),
  });
const stats = async (cookie: string, range = '12w') =>
  (await call('GET', `/stats?range=${range}`, cookie)).json<Stats>();

beforeAll(async () => {
  ctx = await setup({ INQUIRY_RATE_LIMIT: '100' });
  const { db, demoId } = ctx;
  const [t2] = await db
    .insert(tenants)
    .values({ slug: 'inny', name: 'Inny', theme: pub.theme, defaults: pub.defaults })
    .returning({ id: tenants.id });
  await db.execute(
    sql`insert into catalogs (tenant_id, data) select ${t2!.id}, data from catalogs where tenant_id = ${demoId}`,
  );
  const user = (email: string, tenantId: string, role: 'producer' | 'demo') =>
    upsertUser(db, { email, password: PASSWORD, tenantId, role });
  await user('sklep@test.pl', demoId, 'producer');
  await user('inny@test.pl', t2!.id, 'producer');
  await user('pokaz@test.pl', demoId, 'demo');
});
afterAll(() => teardown(ctx));

it('counts inquiries, offers and orders per period, only for the own company', async () => {
  const shop = await login('sklep@test.pl');
  const sent = await ctx.app.inject({
    method: 'POST',
    url: '/api/public/inquiries',
    payload: {
      tenant: 'demo',
      lang: 'pl',
      contact: {
        name: 'Klient',
        phone: '600 100 200',
        email: 'klient@example.test',
        postalCode: '34-600',
        message: '',
        consent: true,
      },
      config: pub.defaults,
      configCode: encodeConfig(pub.defaults),
    },
  });
  expect(sent.statusCode).toBe(201);
  const offer = async () => (await call('POST', '/quotes', shop, {})).json<{ id: string }>().id;
  const [first, second, old] = [await offer(), await offer(), await offer()];
  for (const id of [first, second, old])
    await call('PATCH', `/quotes/${id}/status`, shop, { status: 'ordered' });
  // Withdrawn: keeps its number and date, but is no longer an order.
  await call('PATCH', `/quotes/${second}/status`, shop, { status: 'draft' });
  // One order from the period before, compared up to the same weekday.
  await ctx.db.execute(
    sql`update quotes set created_at = now() - interval '13 weeks', ordered_at = now() - interval '13 weeks', gross_cents = 50000 where id = ${old}`,
  );
  await ctx.db.execute(sql`update quotes set gross_cents = 1234500 where id = ${first}`);

  const s = await stats(shop);
  expect(s.buckets).toHaveLength(12);
  expect(s.buckets.at(-1)).toMatchObject({ inquiries: 1, quotes: 2, orders: 1 });
  expect(s.totals).toEqual({ inquiries: 1, quotes: 2, orders: 1, orderValue: 12345 });
  expect(s.previous).toEqual({ inquiries: 0, quotes: 1, orders: 1, orderValue: 500 });
  expect(s.inquiryCounts).toEqual({ new: 1 });
  expect(s.quoteCounts).toEqual({ draft: 1, ordered: 2 });

  const year = await stats(shop, '12m');
  expect(year.buckets).toHaveLength(12);
  expect(year.buckets.every((b) => b.start.endsWith('-01'))).toBe(true);
  expect(year.totals.orders).toBe(2);

  const other = await stats(await login('inny@test.pl'));
  expect(other.totals).toEqual({ inquiries: 0, quotes: 0, orders: 0, orderValue: 0 });
  expect(other.quoteCounts).toEqual({});
});

it('starts weeks at midnight in Poland', async () => {
  const shop = await login('sklep@test.pl');
  const { buckets } = await stats(shop);
  const monday = buckets[5]!.start;
  const before = buckets[4]!.start;
  // 23:30 UTC on Sunday is already Monday in Warsaw, in winter and in summer.
  await ctx.db.execute(
    sql`update quotes set created_at = (${monday}::timestamp - interval '30 minutes') at time zone 'UTC'`,
  );
  const after = (await stats(shop)).buckets;
  expect(after.find((b) => b.start === monday)!.quotes).toBe(3);
  expect(after.find((b) => b.start === before)!.quotes).toBe(0);
});

it('demo login has sample offers, and its own first offer still gets number 0001', async () => {
  const c = await login('pokaz@test.pl');
  const s = await stats(c);
  // How many samples fall into 12 weeks depends on the weekday.
  expect(s.totals.inquiries).toBeGreaterThan(15);
  expect(s.totals.quotes).toBeGreaterThan(10);
  expect(s.totals.orders).toBeGreaterThan(7);
  // Two years of history: something in every month, and a year to compare with.
  const year = await stats(c, '12m');
  expect(year.buckets.every((b) => b.inquiries > 0)).toBe(true);
  expect(year.previous.orders).toBeGreaterThan(3);
  expect(s.totals.orderValue).toBeGreaterThan(0);
  const { id } = (await call('POST', '/quotes', c, {})).json<{ id: string }>();
  expect((await call('GET', `/quotes/${id}`, c)).json<{ number: string }>().number).toMatch(
    /-0001$/,
  );
  const [row] = await ctx.db.select({ n: sql<number>`count(*)::int` }).from(quotes);
  expect(row!.n).toBe(56);
});

it('needs a login and a known range', async () => {
  expect((await call('GET', '/stats', '')).statusCode).toBe(401);
  expect((await call('GET', '/stats?range=1d', await login('sklep@test.pl'))).statusCode).toBe(400);
});
