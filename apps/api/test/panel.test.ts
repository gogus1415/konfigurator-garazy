import { existsSync } from 'node:fs';
import path from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { encodeConfig, publicTenantSchema, type InquiryInput } from '@garage/shared';
import demo from '@garage/shared/tenants/demo.json';
import { catalogs, files, inquiries, tenants } from '../src/db/schema';
import { applyRetention } from '../src/routes/panel';
import { upsertUser } from '../src/db/seed';
import { setup, teardown, type TestCtx } from './helpers';

const pub = publicTenantSchema.parse(demo);
const PASSWORD = 'bardzo-tajne-haslo-1';
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let ctx: TestCtx;
let otherId: string;
const H = { 'x-garage': '1' };

function inquiry(tenant: string, name: string): InquiryInput {
  return {
    tenant,
    lang: 'pl',
    contact: {
      name,
      phone: '600 100 200',
      email: `${name.split(' ')[0]!.toLowerCase()}@example.test`,
      postalCode: '34-600',
      message: '',
      consent: true,
    },
    config: pub.defaults,
    configCode: encodeConfig(pub.defaults),
    screenshot: PNG,
  };
}

async function login(email: string, password = PASSWORD) {
  const r = await ctx.app.inject({
    method: 'POST',
    url: '/api/panel/auth/login',
    headers: H,
    payload: { email, password },
  });
  const c = r.cookies.find((x) => x.name === 'gsid');
  return { status: r.statusCode, cookie: c ? `gsid=${c.value}` : '' };
}

let demoCookie = '';
let otherCookie = '';
let demoInquiryId = '';
let otherInquiryId = '';

beforeAll(async () => {
  ctx = await setup();
  const [o] = await ctx.db
    .insert(tenants)
    .values({
      slug: 'inny',
      name: 'Inny producent',
      theme: pub.theme,
      defaults: pub.defaults,
      inquiryPrefix: 'IN',
    })
    .returning({ id: tenants.id });
  otherId = o!.id;
  await ctx.db.insert(catalogs).values({ tenantId: otherId, data: pub.catalog });
  await upsertUser(ctx.db, {
    email: 'Biuro@Stalgar-demo.test',
    password: PASSWORD,
    tenantId: ctx.demoId,
    role: 'producer',
    name: 'Anna',
  });
  await upsertUser(ctx.db, {
    email: 'szef@inny.test',
    password: PASSWORD,
    tenantId: otherId,
    role: 'producer',
  });
  await upsertUser(ctx.db, {
    email: 'admin@platforma.test',
    password: PASSWORD,
    tenantId: null,
    role: 'admin',
  });
  for (const [t, n] of [
    ['demo', 'Jan Kowalski'],
    ['demo', 'Ewa Nowak'],
    ['inny', 'Piotr Obcy'],
  ] as const) {
    const r = await ctx.app.inject({
      method: 'POST',
      url: '/api/public/inquiries',
      payload: inquiry(t, n),
    });
    expect(r.statusCode).toBe(201);
  }
  const all = await ctx.db.select().from(inquiries);
  demoInquiryId = all.find((i) => i.name === 'Jan Kowalski')!.id;
  otherInquiryId = all.find((i) => i.name === 'Piotr Obcy')!.id;
  demoCookie = (await login('biuro@stalgar-demo.test')).cookie;
  otherCookie = (await login('szef@inny.test')).cookie;
});
afterAll(async () => teardown(ctx));

describe('auth', () => {
  it('rejects wrong passwords and unknown users the same way', async () => {
    expect((await login('biuro@stalgar-demo.test', 'zle-haslo-123')).status).toBe(401);
    expect((await login('nikt@nigdzie.test')).status).toBe(401);
  });

  it('requires a session and the CSRF header', async () => {
    expect((await ctx.app.inject('/api/panel/inquiries')).statusCode).toBe(401);
    const noHeader = await ctx.app.inject({
      method: 'POST',
      url: '/api/panel/auth/login',
      payload: { email: 'biuro@stalgar-demo.test', password: PASSWORD },
    });
    expect(noHeader.statusCode).toBe(403);
  });

  it('sets an httpOnly SameSite=Strict cookie and reports the user', async () => {
    const r = await ctx.app.inject({
      method: 'POST',
      url: '/api/panel/auth/login',
      headers: H,
      payload: { email: 'biuro@stalgar-demo.test', password: PASSWORD },
    });
    const c = r.cookies.find((x) => x.name === 'gsid')!;
    expect(c.httpOnly).toBe(true);
    expect(c.sameSite).toBe('Strict');
    const me = await ctx.app.inject({ url: '/api/panel/auth/me', headers: { cookie: demoCookie } });
    expect(me.json()).toMatchObject({
      user: { name: 'Anna', role: 'producer' },
      tenant: { slug: 'demo' },
    });
  });

  it('resets a password with a one-time e-mailed token', async () => {
    ctx.mailer.sent.length = 0;
    await ctx.app.inject({
      method: 'POST',
      url: '/api/panel/auth/reset-request',
      headers: H,
      payload: { email: 'szef@inny.test' },
    });
    const token = /#\/reset\/([\w-]+)/.exec(ctx.mailer.sent.at(-1)!.text)![1]!;
    const reset = (password: string) =>
      ctx.app.inject({
        method: 'POST',
        url: '/api/panel/auth/reset',
        headers: H,
        payload: { token, password },
      });
    expect((await reset('')).statusCode).toBe(400);
    // Any non-empty password is accepted, however short.
    expect((await reset('abc')).statusCode).toBe(200);
    expect((await reset('jeszcze-inne-haslo')).statusCode).toBe(400);
    expect((await login('szef@inny.test', 'abc')).status).toBe(200);
    // Old sessions were logged out.
    const me = await ctx.app.inject({
      url: '/api/panel/auth/me',
      headers: { cookie: otherCookie },
    });
    expect(me.statusCode).toBe(401);
    otherCookie = (await login('szef@inny.test', 'abc')).cookie;
  });
});

describe('tenant isolation', () => {
  it('lists only own inquiries', async () => {
    const a = await ctx.app.inject({
      url: '/api/panel/inquiries',
      headers: { cookie: demoCookie },
    });
    expect(
      a
        .json<{ items: { name: string }[] }>()
        .items.map((i) => i.name)
        .sort(),
    ).toEqual(['Ewa Nowak', 'Jan Kowalski']);
    const b = await ctx.app.inject({
      url: '/api/panel/inquiries',
      headers: { cookie: otherCookie },
    });
    expect(b.json<{ items: { name: string }[] }>().items.map((i) => i.name)).toEqual([
      'Piotr Obcy',
    ]);
  });

  it("returns 404 for every operation on another tenant's inquiry", async () => {
    const cookie = demoCookie;
    const id = otherInquiryId;
    const [f] = await ctx.db.select().from(files).where(eq(files.inquiryId, id));
    const calls = [
      { method: 'GET' as const, url: `/api/panel/inquiries/${id}` },
      { method: 'GET' as const, url: `/api/panel/inquiries/${id}/files/${f!.id}` },
      { method: 'GET' as const, url: `/api/panel/inquiries/${demoInquiryId}/files/${f!.id}` },
      { method: 'GET' as const, url: `/api/panel/inquiries/${id}/export` },
      {
        method: 'PATCH' as const,
        url: `/api/panel/inquiries/${id}/status`,
        payload: { status: 'rejected' },
      },
      { method: 'POST' as const, url: `/api/panel/inquiries/${id}/notes`, payload: { text: 'x' } },
      {
        method: 'PUT' as const,
        url: `/api/panel/inquiries/${id}/adjustment`,
        payload: { correction: 0, discountPct: 0, distanceKm: null },
      },
      { method: 'DELETE' as const, url: `/api/panel/inquiries/${id}` },
    ];
    for (const c of calls) {
      const r = await ctx.app.inject({ ...c, headers: { ...H, cookie } });
      expect(r.statusCode, `${c.method} ${c.url}`).toBe(404);
    }
    const [still] = await ctx.db.select().from(inquiries).where(eq(inquiries.id, id));
    expect(still?.status).toBe('new');
  });

  it('lets an admin act on a chosen tenant only', async () => {
    const admin = (await login('admin@platforma.test')).cookie;
    expect(
      (await ctx.app.inject({ url: '/api/panel/inquiries', headers: { cookie: admin } }))
        .statusCode,
    ).toBe(400);
    const r = await ctx.app.inject({
      url: '/api/panel/inquiries?tenant=inny',
      headers: { cookie: admin },
    });
    expect(r.json<{ total: number }>().total).toBe(1);
  });
});

describe('inquiry workflow', () => {
  it('filters and searches', async () => {
    const r = await ctx.app.inject({
      url: '/api/panel/inquiries?q=nowak',
      headers: { cookie: demoCookie },
    });
    expect(r.json<{ total: number }>().total).toBe(1);
    const s = await ctx.app.inject({
      url: '/api/panel/inquiries?status=ordered',
      headers: { cookie: demoCookie },
    });
    expect(s.json<{ total: number }>().total).toBe(0);
    const pct = await ctx.app.inject({
      url: '/api/panel/inquiries?q=%25',
      headers: { cookie: demoCookie },
    });
    expect(pct.json<{ total: number }>().total).toBe(0);
  });

  it('shows details with spec, price breakdown and files', async () => {
    const r = await ctx.app.inject({
      url: `/api/panel/inquiries/${demoInquiryId}`,
      headers: { cookie: demoCookie },
    });
    const d = r.json<{
      spec: { label: string }[];
      price: { total: number; final: number; lines: unknown[]; bom: unknown[] };
      files: { id: string; kind: string }[];
    }>();
    expect(d.spec.length).toBeGreaterThan(4);
    expect(d.price.total).toBeGreaterThan(0);
    expect(d.price.final).toBe(d.price.total);
    expect(d.files[0]!.kind).toBe('screenshot');
    const img = await ctx.app.inject({
      url: `/api/panel/inquiries/${demoInquiryId}/files/${d.files[0]!.id}`,
      headers: { cookie: demoCookie },
    });
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
  });

  it('changes status, adds notes and price adjustments with history', async () => {
    const base = { headers: { ...H, cookie: demoCookie } };
    const url = `/api/panel/inquiries/${demoInquiryId}`;
    expect(
      (
        await ctx.app.inject({
          ...base,
          method: 'PATCH',
          url: `${url}/status`,
          payload: { status: 'contacted' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await ctx.app.inject({
          ...base,
          method: 'PATCH',
          url: `${url}/status`,
          payload: { status: 'zle' },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await ctx.app.inject({
          ...base,
          method: 'POST',
          url: `${url}/notes`,
          payload: { text: 'Dzwonić po 16' },
        })
      ).statusCode,
    ).toBe(201);
    const adj = await ctx.app.inject({
      ...base,
      method: 'PUT',
      url: `${url}/adjustment`,
      payload: { correction: 500, discountPct: 10, distanceKm: 100 },
    });
    const p = adj.json<{ price: { total: number; final: number; distanceKm: number } }>().price;
    expect(p.distanceKm).toBe(100);
    expect(p.final).toBe(Math.round(((p.total + 500) * 0.9) / 10) * 10);

    const d = await ctx.app.inject({ url, headers: { cookie: demoCookie } });
    const events = d.json<{
      events: { type: string; data: Record<string, unknown>; user: string | null }[];
    }>().events;
    expect(events.map((e) => e.type)).toEqual(['created', 'status', 'note', 'price']);
    expect(events[1]).toMatchObject({ data: { from: 'new', to: 'contacted' }, user: 'Anna' });
  });

  it('exports CSV safe for spreadsheets', async () => {
    await ctx.db
      .update(inquiries)
      .set({ name: '=HYPERLINK("x")' })
      .where(eq(inquiries.id, demoInquiryId));
    const r = await ctx.app.inject({
      url: '/api/panel/inquiries.csv',
      headers: { cookie: demoCookie },
    });
    expect(r.headers['content-type']).toContain('text/csv');
    const lines = r.body
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('Numer;Data;Status');
    expect(r.body).toContain(`"'=HYPERLINK(""x"")"`);
    expect(r.body).not.toContain('Piotr');
  });

  it('exports and deletes customer data (RODO)', async () => {
    const ewa = (await ctx.db.select().from(inquiries).where(eq(inquiries.name, 'Ewa Nowak')))[0]!;
    const ex = await ctx.app.inject({
      url: `/api/panel/inquiries/${ewa.id}/export`,
      headers: { cookie: demoCookie },
    });
    expect(ex.json()).toMatchObject({ inquiry: { contact: { name: 'Ewa Nowak' } } });
    const [f] = await ctx.db.select().from(files).where(eq(files.inquiryId, ewa.id));
    const abs = path.join(ctx.uploadDir, f!.path);
    expect(existsSync(abs)).toBe(true);
    const del = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/panel/inquiries/${ewa.id}`,
      headers: { ...H, cookie: demoCookie },
    });
    expect(del.statusCode).toBe(200);
    expect(existsSync(abs)).toBe(false);
    expect(await ctx.db.select().from(inquiries).where(eq(inquiries.id, ewa.id))).toHaveLength(0);
  });

  it('removes inquiries past the retention period', async () => {
    await ctx.db
      .update(inquiries)
      .set({ createdAt: sql`now() - interval '25 months'` })
      .where(eq(inquiries.id, otherInquiryId));
    expect(
      await applyRetention({
        env: { UPLOAD_DIR: ctx.uploadDir } as never,
        db: ctx.db,
        mailer: ctx.mailer,
        sms: { send: async () => {} },
      }),
    ).toBe(1);
    expect(
      await ctx.db.select().from(inquiries).where(eq(inquiries.id, otherInquiryId)),
    ).toHaveLength(0);
  });
});
