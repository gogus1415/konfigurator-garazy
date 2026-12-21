import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { upsertUser } from '../src/db/seed';
import { setup, teardown, type TestCtx } from './helpers';

const PASSWORD = 'bardzo-tajne-haslo-1';
const H = { 'x-garage': '1' };
let ctx: TestCtx;
let admin = '';
let producer = '';

async function login(email: string) {
  const r = await ctx.app.inject({
    method: 'POST',
    url: '/api/panel/auth/login',
    headers: H,
    payload: { email, password: PASSWORD },
  });
  return `gsid=${r.cookies.find((c) => c.name === 'gsid')!.value}`;
}

beforeAll(async () => {
  ctx = await setup();
  await upsertUser(ctx.db, {
    email: 'admin@platforma.test',
    password: PASSWORD,
    tenantId: null,
    role: 'admin',
  });
  await upsertUser(ctx.db, {
    email: 'biuro@stalgar-demo.test',
    password: PASSWORD,
    tenantId: ctx.demoId,
    role: 'producer',
  });
  admin = await login('admin@platforma.test');
  producer = await login('biuro@stalgar-demo.test');
});
afterAll(async () => teardown(ctx));

const req = (
  cookie: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  payload?: unknown,
) => ctx.app.inject({ method, url, headers: { ...H, cookie }, payload: payload as object });

describe('admin', () => {
  it('is closed to producers', async () => {
    expect((await req(producer, 'GET', '/api/panel/admin/tenants')).statusCode).toBe(403);
    expect(
      (await req(producer, 'POST', '/api/panel/admin/tenants', { slug: 'x-y', name: 'X' }))
        .statusCode,
    ).toBe(403);
  });

  it('creates a producer from the template, with an account that can log in', async () => {
    const r = await req(admin, 'POST', '/api/panel/admin/tenants', {
      slug: 'blachy-nowak',
      name: 'Blachy Nowak',
    });
    expect(r.statusCode).toBe(201);
    expect(
      (
        await req(admin, 'POST', '/api/panel/admin/tenants', {
          slug: 'blachy-nowak',
          name: 'Duplikat',
        })
      ).statusCode,
    ).toBe(409);
    const pub = await ctx.app.inject('/api/public/tenants/blachy-nowak');
    expect(pub.json()).toMatchObject({ theme: { brandName: 'Blachy Nowak', logo: null } });

    const u = await req(admin, 'POST', '/api/panel/admin/tenants/blachy-nowak/users', {
      email: 'szef@blachy-nowak.test',
      name: 'Szef',
      password: 'krotkie',
    });
    expect(u.statusCode).toBe(400);
    expect(
      (
        await req(admin, 'POST', '/api/panel/admin/tenants/blachy-nowak/users', {
          email: 'szef@blachy-nowak.test',
          name: 'Szef',
          password: PASSWORD,
        })
      ).statusCode,
    ).toBe(201);
    const me = await ctx.app.inject({
      url: '/api/panel/auth/me',
      headers: { cookie: await login('szef@blachy-nowak.test') },
    });
    expect(me.json()).toMatchObject({ tenant: { slug: 'blachy-nowak' } });
    // An e-mail of another producer's account cannot be taken over.
    expect(
      (
        await req(admin, 'POST', '/api/panel/admin/tenants/blachy-nowak/users', {
          email: 'biuro@stalgar-demo.test',
          password: PASSWORD,
        })
      ).statusCode,
    ).toBe(409);
  });

  it('validates settings, catalog and price list with readable errors', async () => {
    const d = (await req(admin, 'GET', '/api/panel/admin/tenants/blachy-nowak')).json<{
      settings: Record<string, unknown> & { theme: Record<string, unknown> };
      catalog: Record<string, unknown> & { colors: unknown[] };
      priceList: Record<string, unknown>;
    }>();
    const bad = await req(admin, 'PUT', '/api/panel/admin/tenants/blachy-nowak', {
      ...d.settings,
      allowedOrigins: ['https://www.blachy-nowak.test/sklep'],
      theme: { ...d.settings.theme, accent: 'pomarańczowy' },
    });
    expect(bad.statusCode).toBe(400);
    const msgs = bad.json<{ issues: string[] }>().issues.join('\n');
    expect(msgs).toContain('allowedOrigins.0');
    expect(msgs).toContain('theme.accent');

    const ok = await req(admin, 'PUT', '/api/panel/admin/tenants/blachy-nowak', {
      ...d.settings,
      allowedOrigins: ['https://www.blachy-nowak.test'],
      notifyEmails: ['biuro@blachy-nowak.test'],
      theme: { ...d.settings.theme, accent: '#1D5FA8' },
    });
    expect(ok.statusCode).toBe(200);

    const badCatalog = await req(admin, 'PUT', '/api/panel/admin/tenants/blachy-nowak/catalog', {
      catalog: { ...d.catalog, colors: [] },
    });
    expect(badCatalog.statusCode).toBe(400);
    expect(badCatalog.json<{ issues: string[] }>().issues[0]).toContain('colors');

    // A ready-made model referring to a missing colour is refused with its id.
    const presets = (
      d.catalog as unknown as { presets: { id: string; config: { wallColor: string } }[] }
    ).presets;
    expect(presets.length).toBeGreaterThan(0);
    const broken = presets.map((p, i) =>
      i === 0 ? { ...p, config: { ...p.config, wallColor: 'nie-ma' } } : p,
    );
    const badPreset = await req(admin, 'PUT', '/api/panel/admin/tenants/blachy-nowak/catalog', {
      catalog: { ...d.catalog, presets: broken },
    });
    expect(badPreset.statusCode).toBe(400);
    expect(badPreset.json<{ issues: string[] }>().issues[0]).toContain(`presets.${presets[0]!.id}`);

    const okCatalog = await req(admin, 'PUT', '/api/panel/admin/tenants/blachy-nowak/catalog', {
      catalog: d.catalog,
    });
    expect(okCatalog.statusCode).toBe(200);

    const badPrices = await req(admin, 'PUT', '/api/panel/admin/tenants/blachy-nowak/prices', {
      priceList: { ...d.priceList, markup: -1 },
    });
    expect(badPrices.statusCode).toBe(400);
  });

  it('lists tenants with inquiry counts', async () => {
    const r = await req(admin, 'GET', '/api/panel/admin/tenants');
    const items = r.json<{ items: { slug: string; inquiries: number }[] }>().items;
    expect(items.map((i) => i.slug).sort()).toEqual(['blachy-nowak', 'demo']);
  });
});
