import { readFile } from 'node:fs/promises';
import { eq, isNull, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { encodeConfig, publicTenantSchema, type QuoteData } from '@garage/shared';
import demo from '@garage/shared/tenants/demo.json';
import { customers, inquiries, quotes, tenants } from '../src/db/schema';
import { upsertUser } from '../src/db/seed';
import { setup, teardown, type TestCtx } from './helpers';

const pub = publicTenantSchema.parse(demo);
const PASSWORD = 'bardzo-tajne-haslo-1';
const H = { 'x-garage': '1' };

interface Item {
  id: string;
  name: string;
  phone: string;
  address: string;
  inquiries: number;
  quotes: number;
  orders: number;
  orderValue: number;
  lastOrder: { id: string; number: string; description: string } | null;
}
interface List {
  items: Item[];
  total: number;
  counts: { all: number; ordered: number };
}

let ctx: TestCtx;
let shop: string;
let other: string;
let visitors = 0;
async function login(email: string) {
  const r = await ctx.app.inject({
    method: 'POST',
    url: '/api/panel/auth/login',
    remoteAddress: `10.3.0.${++visitors}`,
    headers: H,
    payload: { email, password: PASSWORD },
  });
  expect(r.statusCode).toBe(200);
  return r.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}
const call = (
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  cookie: string,
  payload?: object,
) =>
  ctx.app.inject({
    method,
    url: `/api/panel${url}`,
    headers: { ...H, cookie },
    ...(payload ? { payload } : {}),
  });
const list = async (q = '', cookie = shop) =>
  (await call('GET', `/customers?q=${encodeURIComponent(q)}`, cookie)).json<List>();
const names = async (q: string, cookie = shop) =>
  (await list(q, cookie)).items.map((i) => i.name).sort();

async function send(name: string, phone: string, email: string) {
  const r = await ctx.app.inject({
    method: 'POST',
    url: '/api/public/inquiries',
    payload: {
      tenant: 'demo',
      lang: 'pl',
      contact: { name, phone, email, postalCode: '34-600', message: '', consent: true },
      config: pub.defaults,
      configCode: encodeConfig(pub.defaults),
    },
  });
  expect(r.statusCode).toBe(201);
  const { number } = r.json<{ number: string }>();
  const [row] = await ctx.db
    .select({ id: inquiries.id })
    .from(inquiries)
    .where(eq(inquiries.number, number));
  return row!.id;
}
const offer = async (body: object = {}, cookie = shop) => {
  const r = await call('POST', '/quotes', cookie, body);
  expect(r.statusCode).toBe(201);
  return r.json<{ id: string }>().id;
};
async function type(id: string, customer: Partial<QuoteData['customer']>) {
  const { data } = (await call('GET', `/quotes/${id}`, shop)).json<{ data: QuoteData }>();
  const next = { ...data, customer: { ...data.customer, ...customer } };
  expect((await call('PUT', `/quotes/${id}`, shop, { data: next })).statusCode).toBe(200);
}

beforeAll(async () => {
  ctx = await setup({ INQUIRY_RATE_LIMIT: '1000' });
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
  shop = await login('sklep@test.pl');
  other = await login('inny@test.pl');
});
afterAll(() => teardown(ctx));
beforeEach(async () => {
  await ctx.db.delete(quotes);
  await ctx.db.delete(inquiries);
  await ctx.db.delete(customers);
});

describe('client base from inquiries', () => {
  it('puts inquiries with the same e-mail or phone under one customer', async () => {
    await send('Jan Kowalski', '600 100 200', 'jan@example.test');
    await send('J. Kowalski', '+48 600-100-200', 'biuro@example.test');
    await send('Jan Kowalski', '700 000 000', 'JAN@example.test');
    // The same name is not the same person.
    await send('Jan Kowalski', '511 222 333', 'inny.jan@example.test');
    const l = await list('kowalski');
    expect(l.total).toBe(2);
    expect(l.items.map((i) => i.inquiries).sort()).toEqual([1, 3]);
  });

  it('creates one customer for inquiries arriving at the same time', async () => {
    await Promise.all(
      Array.from({ length: 6 }, () => send('Ewa Nowak', '600 100 201', 'ewa@example.test')),
    );
    expect((await list()).items).toMatchObject([{ name: 'Ewa Nowak', inquiries: 6 }]);
  });
});

describe('search and card', () => {
  it('finds a customer and what they ordered', async () => {
    const first = await send('Łukasz Żółć', '600 100 202', 'lukasz@example.test');
    await send('Anna Nowak', '600 100 203', 'anna@example.test');
    const id = await offer({ inquiryId: first });
    await call('PATCH', `/quotes/${id}/status`, shop, { status: 'ordered' });
    const [found] = (await list('zolc lukasz')).items;
    expect(found).toMatchObject({ name: 'Łukasz Żółć', inquiries: 1, quotes: 1, orders: 1 });
    expect(found!.orderValue).toBeGreaterThan(0);
    expect(found!.lastOrder).toMatchObject({ id });
    expect(found!.lastOrder!.description).toContain('Garaż 3,50 × 5,50 m');
    for (const q of [
      found!.lastOrder!.number.toLowerCase(),
      '600100202',
      '100 202',
      'ŻÓŁĆ',
      'lukasz@',
    ])
      expect(await names(q), q).toEqual(['Łukasz Żółć']);
    for (const q of ['%', '_', 'kowalski', 'nowak łukasz']) expect(await names(q), q).toEqual([]);
    const ordered = (await call('GET', '/customers?ordered=1', shop)).json<List>();
    expect(ordered).toMatchObject({ total: 1, counts: { all: 2, ordered: 1 } });

    const card = (await call('GET', `/customers/${found!.id}`, shop)).json();
    expect(card.inquiries).toHaveLength(1);
    expect(card.quotes).toMatchObject([{ id, status: 'ordered' }]);
    expect(card.customer.phoneKey).toBeUndefined();
  });

  it('keeps corrections made by hand, and a note', async () => {
    const inq = await send('Jan Kowalski', '600 100 200', 'jan@example.test');
    const [c] = (await list()).items;
    const body = {
      name: 'Jan Kowalski (Limanowa)',
      email: 'jan@example.test',
      phone: '600 100 299',
      address: 'Krótka 1, 34-600 Limanowa',
      taxId: '',
      note: 'Dzwonić po 16',
    };
    expect((await call('PUT', `/customers/${c!.id}`, shop, body)).statusCode).toBe(200);
    expect(
      (await call('PUT', `/customers/${c!.id}`, shop, { ...body, name: ' ' })).statusCode,
    ).toBe(400);
    await send('Jan Kowalski', '600 100 299', 'nowy@example.test');
    await type(await offer({ inquiryId: inq }), { name: 'Kowalski Jan', taxId: '123' });
    const card = (await call('GET', `/customers/${c!.id}`, shop)).json();
    expect(card.customer).toMatchObject({ ...body, taxId: '123' });
    expect(card.inquiries).toHaveLength(2);
  });
});

describe('client base from offers written by hand', () => {
  it('follows typing without leaving half-written customers behind', async () => {
    const id = await offer();
    expect((await list()).total).toBe(0);
    for (const name of ['K', 'Kowal', 'Kowalski']) await type(id, { name });
    await type(id, { phone: '600 100' });
    await type(id, { phone: '600 100 200', address: 'Limanowa' });
    expect((await list()).items).toMatchObject([
      { name: 'Kowalski', phone: '600 100 200', address: 'Limanowa', quotes: 1 },
    ]);
    await type(id, { name: '', phone: '' });
    expect((await list()).total).toBe(0);
  });

  it('recognises a known customer by phone once it is typed', async () => {
    await send('Jan Kowalski', '600 100 200', 'jan@example.test');
    const id = await offer();
    await type(id, { name: 'Kowalski' });
    expect((await list()).total).toBe(2);
    await type(id, { phone: '600100200' });
    expect((await list()).items).toMatchObject([{ name: 'Jan Kowalski', inquiries: 1, quotes: 1 }]);
    // Another person after all: the first customer stays as they were.
    await type(id, { name: 'Ewa Nowak', phone: '600 100 555' });
    expect(await names('')).toEqual(['Ewa Nowak', 'Jan Kowalski']);
  });

  it('starts a new offer from the client base, and copies keep the customer', async () => {
    const id = await offer();
    await type(id, { name: 'Firma Bez Telefonu' });
    const [c] = (await list()).items;
    const next = await offer({ customerId: c!.id });
    const q = (await call('GET', `/quotes/${next}`, shop)).json();
    expect(q).toMatchObject({
      customerId: c!.id,
      data: { customer: { name: 'Firma Bez Telefonu' } },
    });
    await call('POST', `/quotes/${next}/copy`, shop);
    expect((await list()).items).toMatchObject([{ quotes: 3 }]);
    expect((await call('POST', '/quotes', other, { customerId: c!.id })).statusCode).toBe(404);
  });
});

describe('customer data', () => {
  it('is invisible to other companies and to the demo account', async () => {
    await send('Jan Kowalski', '600 100 200', 'jan@example.test');
    const [c] = (await list()).items;
    const demoUser = await login('pokaz@test.pl');
    const url = `/customers/${c!.id}`;
    const body = { name: 'X', email: '', phone: '', address: '', taxId: '', note: '' };
    for (const cookie of [other, demoUser]) {
      expect((await list('jan@example.test', cookie)).total).toBe(0);
      expect((await call('GET', url, cookie)).statusCode).toBe(404);
      expect((await call('GET', `${url}/export`, cookie)).statusCode).toBe(404);
      expect((await call('PUT', url, cookie, body)).statusCode).toBe(404);
      expect((await call('DELETE', url, cookie)).statusCode).toBe(404);
    }
    expect((await call('GET', '/customers', '')).statusCode).toBe(401);
    expect((await list('', other)).counts).toEqual({ all: 0, ordered: 0 });
  });

  it('is exported and deleted as a whole, and goes with the last document', async () => {
    const inq = await send('Jan Kowalski', '600 100 200', 'jan@example.test');
    const [c] = (await list()).items;
    await offer({ inquiryId: inq });
    const order = await offer({ customerId: c!.id });
    await call('PATCH', `/quotes/${order}/status`, shop, { status: 'ordered' });
    const exported = (await call('GET', `/customers/${c!.id}/export`, shop)).json();
    expect(exported.inquiries).toHaveLength(1);
    expect(exported.offers).toHaveLength(2);
    expect((await call('DELETE', `/customers/${c!.id}`, shop)).statusCode).toBe(200);
    for (const table of [customers, inquiries, quotes])
      expect(await ctx.db.select().from(table)).toEqual([]);

    const last = await send('Ewa Nowak', '600 100 201', 'ewa@example.test');
    const draft = await offer({ customerId: (await list()).items[0]!.id });
    await call('DELETE', `/inquiries/${last}`, shop);
    expect((await list()).total).toBe(1);
    await call('DELETE', `/quotes/${draft}`, shop);
    expect((await list()).total).toBe(0);
  });
});

it('demo login has customers who came back, removed on logout', async () => {
  const c = await login('pokaz@test.pl');
  expect(await names('kowalsk', c)).toEqual(['Anna Kowalska', 'Jan Kowalski', 'Piotr Kowalski']);
  const [jan] = (await list('jan kowalski', c)).items;
  expect(jan).toMatchObject({ inquiries: 3, orders: 3 });
  const all = await list('', c);
  expect(all.total).toBe(23);
  await call('POST', '/auth/logout', c);
  expect(await ctx.db.select().from(customers)).toEqual([]);
});

it('the migration builds the base from what is already there', async () => {
  await send('Jan Kowalski', '600 100 200', 'jan@example.test');
  const inq = await send('Jan Kowalski', '+48 600 100 200', 'praca@example.test');
  await offer({ inquiryId: inq });
  await type(await offer(), { name: 'Kowalski', phone: '600-100-200' });
  await type(await offer(), { name: 'Ewa Nowak' });
  await offer();
  await login('pokaz@test.pl');
  const picture = async () => {
    const rows = await ctx.db.execute(sql`
      select c.demo_session, c.name, c.email, c.phone_key,
        (select count(*)::int from inquiries i where i.customer_id = c.id) as i,
        (select count(*)::int from quotes q where q.customer_id = c.id) as q
      from customers c order by 1 nulls first, 2, 3`);
    return rows.rows;
  };
  const before = await picture();
  expect(before.filter((r) => r.demo_session === null)).toMatchObject([
    { name: 'Ewa Nowak', i: 0, q: 1 },
    { name: 'Jan Kowalski', i: 2, q: 2 },
  ]);
  await ctx.db.delete(customers);
  const file = await readFile('drizzle/0005_customers.sql', 'utf8');
  await ctx.db.execute(sql.raw(file.slice(file.indexOf('DO $$'))));
  expect(await picture()).toEqual(before);
  // Only the offer nobody has filled in yet has no customer.
  expect(await ctx.db.select().from(quotes).where(isNull(quotes.customerId))).toHaveLength(1);
});
