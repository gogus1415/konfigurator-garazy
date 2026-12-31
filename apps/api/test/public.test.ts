import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { encodeConfig, publicTenantSchema, type InquiryInput } from '@garage/shared';
import demo from '@garage/shared/tenants/demo.json';
import { files, inquiries, inquiryEvents } from '../src/db/schema';
import { setup, teardown, type TestCtx } from './helpers';

const pub = publicTenantSchema.parse(demo);

let ctx: TestCtx;
beforeAll(async () => {
  ctx = await setup({ INQUIRY_RATE_LIMIT: '5' });
});
afterAll(async () => teardown(ctx));

async function jpegWithExif(): Promise<string> {
  const buf = await sharp({
    create: { width: 64, height: 48, channels: 3, background: '#7a8a5a' },
  })
    .jpeg()
    .withExif({ IFD0: { Make: 'TestCam', Model: 'GPS-Phone' } })
    .toBuffer();
  const meta = await sharp(buf).metadata();
  expect(meta.exif).toBeDefined();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

function inquiry(over: Partial<InquiryInput> = {}): InquiryInput {
  return {
    tenant: 'demo',
    lang: 'pl',
    contact: {
      name: 'Jan Testowy',
      phone: '+48 600 100 200',
      email: 'jan@example.test',
      postalCode: '31-000',
      message: 'Proszę o kontakt po 16.',
      consent: true,
    },
    config: pub.defaults,
    configCode: encodeConfig(pub.defaults),
    ...over,
  };
}

describe('public API', () => {
  it('serves health and the public tenant without the price list', async () => {
    expect((await ctx.app.inject('/api/health')).json()).toEqual({ ok: true });
    const r = await ctx.app.inject('/api/public/tenants/demo');
    expect(r.statusCode).toBe(200);
    const body = r.json();
    expect(publicTenantSchema.parse(body).theme.brandName).toBe('Twoja Firma – demo');
    expect(JSON.stringify(body)).not.toContain('wallPerM2');
  });

  it('returns 404 for unknown or malformed tenants', async () => {
    expect((await ctx.app.inject('/api/public/tenants/nie-ma')).statusCode).toBe(404);
    expect((await ctx.app.inject('/api/public/tenants/..%2Fetc')).statusCode).toBe(404);
  });

  it('returns a price range only when the tenant enabled it', async () => {
    const r = await ctx.app.inject({
      method: 'POST',
      url: '/api/public/tenants/demo/estimate',
      payload: { config: pub.defaults },
    });
    expect(r.statusCode).toBe(200);
    if (pub.catalog.priceRange.enabled) {
      const e = r.json<{ min: number; max: number }>();
      expect(e.min).toBeGreaterThan(0);
      expect(e.max).toBeGreaterThan(e.min);
    } else expect(r.body).toBe('null');
  });

  it('stores short configuration codes', async () => {
    const r = await ctx.app.inject({
      method: 'POST',
      url: '/api/public/tenants/demo/configs',
      payload: { config: { ...pub.defaults, width: 4 } },
    });
    const { code } = r.json<{ code: string }>();
    expect(code).toMatch(/^[A-Za-z0-9]{8}$/);
    const g = await ctx.app.inject(`/api/public/configs/${code}`);
    expect(g.json()).toMatchObject({ tenant: 'demo', config: { width: 4 } });
    expect((await ctx.app.inject('/api/public/configs/NOPE1234')).statusCode).toBe(404);
  });

  it('saves an inquiry with images stripped of EXIF and notifies the producer', async () => {
    const photo = await jpegWithExif();
    const r = await ctx.app.inject({
      method: 'POST',
      url: '/api/public/inquiries',
      payload: inquiry({ sitePhoto: photo, screenshot: photo }),
    });
    expect(r.statusCode).toBe(201);
    const { number } = r.json<{ number: string }>();
    expect(number).toBe(`SD-${new Date().getFullYear()}-0001`);

    const [row] = await ctx.db.select().from(inquiries).where(eq(inquiries.number, number));
    expect(row).toMatchObject({ tenantId: ctx.demoId, status: 'new', width: 350, length: 550 });
    const events = await ctx.db
      .select()
      .from(inquiryEvents)
      .where(eq(inquiryEvents.inquiryId, row!.id));
    expect(events.map((e) => e.type)).toEqual(['created']);

    const stored = await ctx.db.select().from(files).where(eq(files.inquiryId, row!.id));
    expect(stored.map((f) => f.kind).sort()).toEqual(['screenshot', 'site_photo']);
    for (const f of stored) {
      expect(f.path.startsWith(ctx.demoId)).toBe(true);
      const meta = await sharp(await readFile(path.join(ctx.uploadDir, f.path))).metadata();
      expect(meta.exif).toBeUndefined();
    }

    await expect.poll(() => ctx.mailer.sent.length).toBe(1);
    const mail = ctx.mailer.sent[0]!;
    expect(mail.to).toEqual(['biuro@twoja-firma.test']);
    expect(mail.replyTo).toBe('jan@example.test');
    expect(mail.subject).toContain(number);
    expect(mail.text).toContain('+48 600 100 200');
    expect(mail.text).toContain('Brama uchylna');
    expect(mail.attachments).toHaveLength(2);
  });

  it('numbers inquiries sequentially per tenant', async () => {
    const r = await ctx.app.inject({
      method: 'POST',
      url: '/api/public/inquiries',
      payload: inquiry(),
    });
    expect(r.json<{ number: string }>().number).toMatch(/-0002$/);
  });

  it('rejects invalid input and invalid configurations', async () => {
    const bad = await ctx.app.inject({
      method: 'POST',
      url: '/api/public/inquiries',
      payload: { ...inquiry(), contact: { ...inquiry().contact, email: 'x' } },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json<{ fields: string[] }>().fields).toContain('contact.email');

    const tooLow = await ctx.app.inject({
      method: 'POST',
      url: '/api/public/inquiries',
      payload: inquiry({ config: { ...pub.defaults, height: 1.8 } }),
    });
    expect(tooLow.statusCode).toBe(422);
  });

  it('silently drops honeypot submissions', async () => {
    const before = (await ctx.db.select().from(inquiries)).length;
    const r = await ctx.app.inject({
      method: 'POST',
      url: '/api/public/inquiries',
      payload: { ...inquiry(), website: 'http://spam.test' },
    });
    expect(r.statusCode).toBe(200);
    expect((await ctx.db.select().from(inquiries)).length).toBe(before);
  });

  it('rate-limits inquiries per IP', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await ctx.app.inject({
        method: 'POST',
        url: '/api/public/inquiries',
        payload: inquiry(),
      });
      codes.push(r.statusCode);
    }
    expect(codes).toContain(429);
  });
});
