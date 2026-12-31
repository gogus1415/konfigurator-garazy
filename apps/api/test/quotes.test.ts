import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { eq, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  encodeConfig,
  publicTenantSchema,
  quoteSettingsSchema,
  type QuoteData,
} from '@garage/shared';
import demo from '@garage/shared/tenants/demo.json';
import { files, quotes, tenants } from '../src/db/schema';
import { upsertUser } from '../src/db/seed';
import { applyRetention } from '../src/routes/panel';
import { setup, teardown, type TestCtx } from './helpers';

const pub = publicTenantSchema.parse(demo);
const PASSWORD = 'bardzo-tajne-haslo-1';
const H = { 'x-garage': '1' };
let ctx: TestCtx;
let shop = '';
let other = '';
let admin = '';
let picture = '';

interface Quote {
  id: string;
  number: string;
  orderNumber: string | null;
  status: string;
  data: QuoteData;
  config: unknown;
  hasRenders: boolean;
  inquiry: { number: string } | null;
}
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = (method: Method, url: string, cookie: string, payload?: object) =>
  ctx.app.inject({
    method,
    url: `/api/panel${url}`,
    headers: { ...H, cookie },
    ...(payload ? { payload } : {}),
  });
const get = async (id: string, cookie = shop) =>
  (await call('GET', `/quotes/${id}`, cookie)).json<Quote>();

let visitors = 0;
async function login(email: string) {
  const r = await ctx.app.inject({
    method: 'POST',
    url: '/api/panel/auth/login',
    remoteAddress: `10.1.0.${++visitors}`,
    headers: H,
    payload: { email, password: PASSWORD },
  });
  expect(r.statusCode).toBe(200);
  return r.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}

async function inquiry(cookie = shop) {
  const r = await ctx.app.inject({
    method: 'POST',
    url: '/api/public/inquiries',
    payload: {
      tenant: 'demo',
      lang: 'pl',
      contact: {
        name: 'Łucja Żółć',
        phone: '600 100 200',
        email: 'lucja@example.test',
        postalCode: '34-600',
        message: '',
        consent: true,
      },
      config: pub.defaults,
      configCode: encodeConfig(pub.defaults),
      sitePhoto: picture,
    },
  });
  const { number } = r.json<{ number: string }>();
  const list = (await call('GET', '/inquiries', cookie)).json<{
    items: { id: string; number: string }[];
  }>();
  return list.items.find((i) => i.number === number)!.id;
}
const create = async (payload: object = {}, cookie = shop) => {
  const r = await call('POST', '/quotes', cookie, payload);
  expect(r.statusCode).toBe(201);
  return r.json<{ id: string }>().id;
};
const dataUrl = (b: Buffer, mime: string) => `data:${mime};base64,${b.toString('base64')}`;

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
  const user = (email: string, tenantId: string | null, role: 'producer' | 'demo' | 'admin') =>
    upsertUser(db, { email, password: PASSWORD, tenantId, role });
  await user('sklep@test.pl', demoId, 'producer');
  await user('inny@test.pl', t2!.id, 'producer');
  await user('pokaz@test.pl', demoId, 'demo');
  await user('admin@test.pl', null, 'admin');
  [shop, other, admin] = [
    await login('sklep@test.pl'),
    await login('inny@test.pl'),
    await login('admin@test.pl'),
  ];
  picture = dataUrl(
    await sharp({ create: { width: 160, height: 96, channels: 3, background: '#88aacc' } })
      .jpeg()
      .toBuffer(),
    'image/jpeg',
  );
});
afterAll(() => teardown(ctx));

describe('company settings', () => {
  const upload = (b: Buffer | string, mime: string) =>
    call('POST', '/logo', shop, { file: dataUrl(Buffer.from(b), mime) });
  const pixels = async (url: string) => {
    const img = sharp(Buffer.from(url.split(',')[1]!, 'base64'));
    return { meta: await img.metadata(), raw: await img.ensureAlpha().raw().toBuffer() };
  };

  it('turns an SVG into a trimmed PNG without its scripts', async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><script>alert(1)</script><rect x="100" y="250" width="400" height="100" fill="#123456"/></svg>';
    const r = await upload(svg, 'image/svg+xml');
    expect(r.statusCode).toBe(200);
    const { url } = r.json<{ url: string }>();
    expect(url).toMatch(/^data:image\/png;base64,/);
    const { meta } = await pixels(url);
    expect(meta.width! / meta.height!).toBeCloseTo(4, 0);
    expect(meta.width).toBeLessThanOrEqual(720);
  });

  it('puts a white logo on a dark background', async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><circle cx="50" cy="50" r="40" fill="#fff"/><circle cx="200" cy="50" r="40" fill="#fff"/></svg>';
    const { raw } = await pixels((await upload(svg, 'image/svg+xml')).json<{ url: string }>().url);
    expect(raw[0]).toBeLessThan(60);
    expect(raw[3]).toBe(255);
  });

  it('rejects files that are not pictures', async () => {
    expect((await upload('nie obraz', 'image/png')).statusCode).toBe(400);
    expect((await upload('<html></html>', 'text/html')).statusCode).toBe(400);
  });

  it('stores logo, colour and details; the logo reaches the public configurator', async () => {
    const { url } = (
      await upload(Buffer.from(picture.split(',')[1]!, 'base64'), 'image/jpeg')
    ).json<{
      url: string;
    }>();
    const quote = quoteSettingsSchema.parse({
      company: { name: 'Blachy Testowe', bankAccount: '00 1111' },
      vatRate: 8,
      depositPct: 10,
      contact: { phone: '+48 000 000 200', hours: 'pn.–pt. 8–16' },
    });
    const empty = await ctx.app.inject('/api/public/tenants/demo');
    expect(empty.json<{ contact: { phone: string } }>().contact.phone).toBe('');
    const r = await call('PUT', '/settings', shop, { accent: '#1d5fa8', logo: url, quote });
    expect(r.statusCode).toBe(200);
    const pubRes = await ctx.app.inject('/api/public/tenants/demo');
    const body = pubRes.json<{ theme: { logo: { url: string }; accent: string } }>();
    expect(body.theme.logo.url).toBe(url);
    expect(body.theme.accent).toBe('#1D5FA8');
    // The number for customers is public; it feeds the call button.
    expect(pubRes.json<{ contact: unknown }>().contact).toEqual(quote.contact);
    const bad = { ...quote, contact: { phone: 'javascript:alert(1)', hours: '' } };
    expect(
      (await call('PUT', '/settings', shop, { accent: '#1D5FA8', quote: bad })).statusCode,
    ).toBe(400);
    // Company settings (bank account, terms) are not part of the public data.
    expect(pubRes.body).not.toContain('00 1111');
    // Leaving the logo out keeps it.
    await call('PUT', '/settings', shop, { accent: '#1D5FA8', quote });
    const after = (await call('GET', '/settings', shop)).json<{ logo: { url: string } }>();
    expect(after.logo.url).toBe(url);
  });

  it('refuses logos that did not go through processing', async () => {
    const quote = quoteSettingsSchema.parse({});
    for (const logo of ['https://evil.test/x.png', 'data:image/svg+xml;base64,PHN2Zy8+'])
      expect(
        (await call('PUT', '/settings', shop, { accent: '#1D5FA8', logo, quote })).statusCode,
      ).toBe(400);
  });
});

describe('offers', () => {
  it('starts from the inquiry with the price shown in the panel', async () => {
    const inq = await inquiry();
    await call('PUT', `/inquiries/${inq}/adjustment`, shop, {
      correction: 300,
      discountPct: 5,
      distanceKm: 100,
    });
    const { price } = (await call('GET', `/inquiries/${inq}`, shop)).json<{
      price: { final: number };
    }>();
    const q = await get(await create({ inquiryId: inq }));
    expect(q.number).toMatch(/^SD-O-\d{4}-0001$/);
    expect(q.data.customer.name).toBe('Łucja Żółć');
    expect(q.data.vatRate).toBe(8);
    expect(q.data.lines.map((l) => l.id)).toEqual(['building', 'transport']);
    const list = (await call('GET', '/quotes', shop)).json<{ items: { gross: number }[] }>();
    expect(list.items[0]!.gross).toBe(price.final);
  });

  it('goes from draft to order, and the inquiry follows', async () => {
    const inq = await inquiry();
    const id = await create({ inquiryId: inq });
    const status = async () =>
      (await call('GET', `/inquiries/${inq}`, shop)).json<{
        inquiry: { status: string };
        quotes: unknown[];
      }>();
    await call('PATCH', `/quotes/${id}/status`, shop, { status: 'sent' });
    expect((await status()).inquiry.status).toBe('quoted');
    await call('PATCH', `/quotes/${id}/status`, shop, { status: 'ordered' });
    const s = await status();
    expect(s.inquiry.status).toBe('ordered');
    expect(s.quotes).toHaveLength(1);
    const q = await get(id);
    expect(q.orderNumber).toMatch(/^SD-Z-\d{4}-0001$/);

    // What the customer confirmed cannot change behind their back.
    expect((await call('PUT', `/quotes/${id}`, shop, { data: q.data })).statusCode).toBe(409);
    expect((await call('DELETE', `/quotes/${id}`, shop)).statusCode).toBe(409);
    const pdf = await call('GET', `/quotes/${id}/pdf`, shop);
    expect(pdf.headers['content-disposition']).toContain(`Zamowienie-${q.orderNumber}.pdf`);

    // Withdrawn and saved again: the same order number.
    await call('PATCH', `/quotes/${id}/status`, shop, { status: 'sent' });
    expect((await status()).inquiry.status).toBe('quoted');
    expect((await call('PUT', `/quotes/${id}`, shop, { data: q.data })).statusCode).toBe(200);
    await call('PATCH', `/quotes/${id}/status`, shop, { status: 'ordered' });
    expect((await get(id)).orderNumber).toBe(q.orderNumber);
  });

  it('shows on the inquiry list what still needs work', async () => {
    const asked = await inquiry();
    const row = async (status = '') =>
      (await call('GET', `/inquiries?status=${status}`.replace(/\?status=$/, ''), shop))
        .json<{ items: { id: string; status: string; quote: unknown }[] }>()
        .items.find((i) => i.id === asked);
    const to = (id: string, status: string) =>
      call('PATCH', `/quotes/${id}/status`, shop, { status });
    const create = async () =>
      (await call('POST', '/quotes', shop, { inquiryId: asked })).json<{ id: string }>().id;

    expect(await row()).toMatchObject({ status: 'new', quote: null });
    const first = await create();
    expect(await row('todo')).toMatchObject({ status: 'contacted', quote: { status: 'draft' } });
    await to(first, 'ready');
    expect(await row('todo')).toMatchObject({ status: 'contacted', quote: { status: 'ready' } });
    await to(first, 'sent');
    expect(await row('todo')).toBeUndefined();
    expect(await row()).toMatchObject({ status: 'quoted', quote: { status: 'sent', count: 1 } });
    await to(first, 'draft');
    expect(await row('todo')).toMatchObject({ status: 'contacted' });

    // With another offer already sent, taking one back changes nothing for the customer.
    await to(first, 'sent');
    const second = await create();
    await to(second, 'sent');
    await to(second, 'draft');
    expect(await row()).toMatchObject({ status: 'quoted', quote: { status: 'draft', count: 2 } });
    await to(first, 'ordered');
    expect(await row()).toMatchObject({ status: 'ordered', quote: { status: 'ordered' } });
  });

  it('keeps the history of steps, and a PDF does not change the status', async () => {
    const r = await call('POST', '/quotes', shop, {});
    const { id } = r.json<{ id: string }>();
    const get = async () =>
      (await call('GET', `/quotes/${id}`, shop)).json<{
        status: string;
        data: QuoteData;
        events: { action: string; gross: number | null }[];
      }>();
    const actions = async () => (await get()).events.map((e) => e.action);
    const to = (status: string) => call('PATCH', `/quotes/${id}/status`, shop, { status });
    const priceTo = async (unitPrice: number) => {
      const { data } = await get();
      const lines = [{ ...data.lines[0]!, unitPrice }];
      return call('PUT', `/quotes/${id}`, shop, { data: { ...data, lines } });
    };

    await priceTo(1000);
    expect((await call('GET', `/quotes/${id}/pdf?download=1`, shop)).statusCode).toBe(200);
    expect((await get()).status).toBe('draft');
    expect(await actions()).toEqual(['created']);

    await to('ready');
    await to('sent');
    await to('sent');
    expect(await actions()).toEqual(['created', 'ready', 'sent']);

    // Saving without a change is not an edit; a series of saves is one.
    await call('PUT', `/quotes/${id}`, shop, { data: (await get()).data });
    expect(await actions()).toHaveLength(3);
    await priceTo(1100);
    const sentGross = (await get()).events[2]!.gross!;
    await priceTo(900);
    const s = await get();
    expect(s.status).toBe('sent');
    expect(s.events.map((e) => e.action)).toEqual(['created', 'ready', 'sent', 'edited']);
    expect(s.events[3]!.gross).toBeLessThan(sentGross);

    await to('sent');
    await to('ordered');
    expect(await actions()).toEqual(['created', 'ready', 'sent', 'edited', 'sent', 'ordered']);
  });

  it('writes an offer without an inquiry and prices a design added later', async () => {
    const id = await create();
    const q = await get(id);
    expect(q.config).toBeNull();
    expect(
      (await call('PUT', `/quotes/${id}/renders`, shop, { front: picture, back: picture }))
        .statusCode,
    ).toBe(409);
    const lines = [
      ...q.data.lines,
      { id: 'x', name: 'Montaż', description: '', quantity: 1, unit: 'kpl.', unitPrice: 600 },
    ];
    await call('PUT', `/quotes/${id}`, shop, {
      data: { ...q.data, lines },
      config: pub.defaults,
    });
    const after = await get(id);
    expect(after.data.lines[0]!.name).toBe('Garaż 3,50 × 5,50 m');
    expect(after.data.lines[0]!.unitPrice).toBeGreaterThan(1000);
    expect(after.data.lines.at(-1)!.unitPrice).toBe(600);
  });

  it('rejects broken content', async () => {
    const id = await create();
    const { data } = await get(id);
    const bad = [
      { ...data, discount: { kind: 'percent', value: 150 } },
      { ...data, lines: [{ ...data.lines[0], unitPrice: -5 }] },
      { ...data, issueDate: 'jutro' },
    ];
    for (const d of bad)
      expect((await call('PUT', `/quotes/${id}`, shop, { data: d })).statusCode).toBe(400);
  });

  it('makes a PDF with more pages when the design is included', async () => {
    const id = await create({ inquiryId: await inquiry() });
    const up = await call('PUT', `/quotes/${id}/renders`, shop, { front: picture, back: picture });
    expect(up.statusCode).toBe(200);
    const q = await get(id);
    expect(q.hasRenders).toBe(true);
    const pages = async (sections: Partial<QuoteData['sections']>) => {
      const data = { ...q.data, sections: { ...q.data.sections, ...sections } };
      await call('PUT', `/quotes/${id}`, shop, { data });
      const r = await call('GET', `/quotes/${id}/pdf`, shop);
      expect(r.headers['content-type']).toBe('application/pdf');
      expect(r.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
      return r.rawPayload.toString('latin1').match(/\/Type \/Page\b(?!s)/g)!.length;
    };
    const none = { cover: false, visual: false, drawing: false, spec: false, sitePhoto: false };
    expect(await pages(none)).toBe(1);
    expect(await pages({ ...none, drawing: true })).toBe(2);
    expect(
      await pages({ cover: true, visual: true, drawing: true, spec: true, sitePhoto: true }),
    ).toBe(5);
  });

  it('survives long content and every ready-made model', async () => {
    const id = await create();
    const { data } = await get(id);
    const lines = Array.from({ length: 60 }, (_, i) => ({
      id: `l${i}`,
      name: `Pozycja ${i} z dość długą nazwą, która zajmuje więcej niż jedną linię`,
      description: 'opis\n'.repeat(4),
      quantity: 1.5,
      unit: 'm²',
      unitPrice: 12345.67,
    }));
    const terms = 'Bardzo długi warunek umowy. '.repeat(140);
    const sections = { ...data.sections, spec: false };
    const long = { ...data, lang: 'de', lines, terms };
    const versions = [
      { data: long },
      ...pub.catalog.presets.map((p) => ({ data: { ...data, sections }, config: p.config })),
    ];
    for (const version of versions) {
      const saved = await call('PUT', `/quotes/${id}`, shop, version);
      expect(saved.statusCode).toBe(200);
      expect((await call('GET', `/quotes/${id}/pdf`, shop)).statusCode).toBe(200);
    }
  });

  it('copies an offer under a new number and deletes it with its pictures', async () => {
    const id = await create({ inquiryId: await inquiry() });
    await call('PUT', `/quotes/${id}/renders`, shop, { front: picture, back: picture });
    const copy = (await call('POST', `/quotes/${id}/copy`, shop)).json<{ id: string }>().id;
    expect((await get(copy)).number).not.toBe((await get(id)).number);
    const stored = await ctx.db.select().from(files).where(eq(files.quoteId, id));
    expect(stored).toHaveLength(2);
    const abs = path.join(ctx.uploadDir, stored[0]!.path);
    expect(existsSync(abs)).toBe(true);
    expect((await call('DELETE', `/quotes/${id}`, shop)).statusCode).toBe(200);
    expect(existsSync(abs)).toBe(false);
  });
});

describe('isolation', () => {
  it('hides offers from other producers and from anonymous visitors', async () => {
    const id = await create({ inquiryId: await inquiry() });
    const tries: [Method, string, object?][] = [
      ['GET', `/quotes/${id}`],
      ['GET', `/quotes/${id}/pdf`],
      ['PUT', `/quotes/${id}`, { data: (await get(id)).data }],
      ['PUT', `/quotes/${id}/renders`, { front: picture, back: picture }],
      ['PATCH', `/quotes/${id}/status`, { status: 'sent' }],
      ['POST', `/quotes/${id}/copy`],
      ['DELETE', `/quotes/${id}`],
    ];
    const demoUser = await login('pokaz@test.pl');
    for (const [method, url, body] of tries) {
      expect((await call(method, url, other, body)).statusCode, `${method} ${url}`).toBe(404);
      expect((await call(method, url, demoUser, body)).statusCode, `${method} ${url}`).toBe(404);
      expect((await call(method, url, '', body)).statusCode, `${method} ${url}`).toBe(401);
    }
    const foreign = await call('POST', '/quotes', other, { inquiryId: await inquiry() });
    expect(foreign.statusCode).toBe(404);
    expect((await call('GET', '/quotes', other)).json<{ total: number }>().total).toBe(0);
    expect((await call('GET', `/quotes/${id}?tenant=demo`, admin)).statusCode).toBe(200);
  });

  it('gives every demo visitor their own logo, details and offers', async () => {
    const a = await login('pokaz@test.pl');
    const b = await login('pokaz@test.pl');
    const before = await ctx.db.select().from(tenants).where(eq(tenants.slug, 'demo'));
    const { url } = (await call('POST', '/logo', a, { file: picture })).json<{ url: string }>();
    const quote = quoteSettingsSchema.parse({ company: { name: 'Firma Gościa' } });
    await call('PUT', '/settings', a, { accent: '#00AA00', logo: url, quote });
    type S = { accent: string; quote: { company: { name: string } } };
    expect((await call('GET', '/settings', a)).json<S>().quote.company.name).toBe('Firma Gościa');
    expect((await call('GET', '/settings', b)).json<S>().quote.company.name).toBe(
      'Twoja Firma – demo',
    );
    expect((await call('GET', '/tenant', a)).json<{ theme: S }>().theme.accent).toBe('#00AA00');
    expect(await ctx.db.select().from(tenants).where(eq(tenants.slug, 'demo'))).toEqual(before);

    const id = await create({}, a);
    expect((await get(id, a)).number).toMatch(/-0001$/);
    expect((await call('GET', `/quotes/${id}`, b)).statusCode).toBe(404);
    expect((await call('GET', `/quotes/${id}`, shop)).statusCode).toBe(404);
    expect((await call('GET', `/quotes/${id}/pdf`, a)).statusCode).toBe(200);

    const sample = (await call('GET', '/inquiries', a)).json<{ items: { id: string }[] }>();
    const linked = await create({ inquiryId: sample.items[0]!.id }, a);
    await call('PUT', `/quotes/${linked}/renders`, a, { front: picture, back: picture });
    const [file] = await ctx.db.select().from(files).where(eq(files.quoteId, linked));
    const [own] = await ctx.db.select().from(quotes).where(eq(quotes.id, linked));
    const session = eq(quotes.demoSession, own!.demoSession!);
    // Samples and the two above.
    expect(await ctx.db.select().from(quotes).where(session)).toHaveLength(54);
    await call('POST', '/auth/logout', a);
    expect(await ctx.db.select().from(quotes).where(session)).toEqual([]);
    expect(await readdir(path.dirname(path.join(ctx.uploadDir, file!.path)))).not.toContain(
      path.basename(file!.path),
    );
  });
});

describe('customer data', () => {
  it('is exported and deleted together with the inquiry', async () => {
    const inq = await inquiry();
    const id = await create({ inquiryId: inq });
    const exported = await call('GET', `/inquiries/${inq}/export`, shop);
    expect(exported.json<{ offers: unknown[] }>().offers).toHaveLength(1);
    await call('DELETE', `/inquiries/${inq}`, shop);
    expect((await call('GET', `/quotes/${id}`, shop)).statusCode).toBe(404);
  });

  it('of offers without an inquiry follows the retention period', async () => {
    const old = await create();
    const fresh = await create();
    await ctx.db
      .update(quotes)
      .set({ createdAt: new Date(Date.now() - 3 * 365 * 86_400_000) })
      .where(eq(quotes.id, old));
    await applyRetention({ db: ctx.db, env: { UPLOAD_DIR: ctx.uploadDir } } as never);
    expect((await call('GET', `/quotes/${old}`, shop)).statusCode).toBe(404);
    expect((await call('GET', `/quotes/${fresh}`, shop)).statusCode).toBe(200);
  });
});
