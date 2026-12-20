import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tenants } from '../src/db/schema';
import { frameAncestors } from '../src/routes/web';
import { setup, teardown, type TestCtx } from './helpers';

let ctx: TestCtx;
beforeAll(async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'garage-static-'));
  await mkdir(path.join(dir, 'configurator/assets'), { recursive: true });
  await mkdir(path.join(dir, 'panel'), { recursive: true });
  await writeFile(path.join(dir, 'configurator/index.html'), '<!doctype html><title>k</title>');
  await writeFile(path.join(dir, 'configurator/assets/app.js'), 'console.log(1)');
  await writeFile(path.join(dir, 'panel/index.html'), '<!doctype html><title>p</title>');
  await writeFile(path.join(dir, 'embed.js'), '(()=>{})()');
  ctx = await setup({ STATIC_DIR: dir });
  await ctx.db
    .update(tenants)
    .set({
      allowedOrigins: [
        'https://www.stalgar-demo.test',
        'javascript:alert(1)',
        "https://x.test 'unsafe'",
      ],
    })
    .where(eq(tenants.id, ctx.demoId));
});
afterAll(async () => teardown(ctx));

describe('static front-ends', () => {
  it('builds frame-ancestors only from valid origins', () => {
    expect(
      frameAncestors(['https://a.pl', 'http://localhost:8080', '*', 'https://b.pl/path']),
    ).toBe("'self' https://a.pl http://localhost:8080");
  });

  it("serves the configurator with the tenant's allowed embedding domains", async () => {
    const r = await ctx.app.inject('/?tenant=demo&embed=1');
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-security-policy']).toBe(
      "frame-ancestors 'self' https://www.stalgar-demo.test",
    );
    const unknown = await ctx.app.inject('/?tenant=nie-ma');
    expect(unknown.headers['content-security-policy']).toBe("frame-ancestors 'self'");
  });

  it('never allows framing the panel', async () => {
    const r = await ctx.app.inject('/panel/');
    expect(r.headers['content-security-policy']).toBe("frame-ancestors 'none'");
  });

  it('serves assets and embed.js', async () => {
    expect((await ctx.app.inject('/assets/app.js')).statusCode).toBe(200);
    const e = await ctx.app.inject('/embed.js');
    expect(e.headers['content-type']).toContain('javascript');
    expect(e.headers['access-control-allow-origin']).toBe('*');
    expect((await ctx.app.inject('/assets/../../etc/passwd')).statusCode).toBe(404);
  });
});
