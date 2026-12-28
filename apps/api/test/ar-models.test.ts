import { mkdtemp, readdir, stat, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AR_MODEL_MAX_BYTES,
  AR_MODEL_TTL_MS,
  findArModel,
  isSelfContainedGlb,
  purgeArModels,
  storeArModel,
} from '../src/lib/ar-models';
import { setup, teardown, type TestCtx } from './helpers';

function glb(json: unknown): Buffer {
  let text = JSON.stringify(json);
  while (text.length % 4) text += ' ';
  const head = Buffer.alloc(20);
  head.write('glTF', 0, 'latin1');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + text.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.write('JSON', 16, 'latin1');
  return Buffer.concat([head, Buffer.from(text)]);
}
const model = (name: string) => glb({ asset: { version: '2.0' }, nodes: [{ name }] });

describe('GLB validation', () => {
  it('accepts self-contained binary glTF 2.0 only', () => {
    const ok = model('garaz');
    expect(isSelfContainedGlb(ok)).toBe(true);
    expect(isSelfContainedGlb(ok.subarray(0, ok.length - 4))).toBe(false);
    expect(isSelfContainedGlb(Buffer.from('<!doctype html><script>alert(1)</script>'))).toBe(false);
    expect(isSelfContainedGlb(Buffer.alloc(0))).toBe(false);
    expect(isSelfContainedGlb(glb({ asset: { version: '1.0' } }))).toBe(false);
    expect(
      isSelfContainedGlb(
        glb({ asset: { version: '2.0' }, images: [{ uri: 'https://obcy.test/a.png' }] }),
      ),
    ).toBe(false);
  });
});

describe('temporary storage', () => {
  it('reuses the file for the same model and removes it after its lifetime', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'garage-ar-'));
    const name = (await storeArModel(model('a'), dir))!;
    const file = (await findArModel(name, dir))!;
    const old = new Date(Date.now() - AR_MODEL_TTL_MS + 60_000);
    await utimes(file, old, old);
    expect(await storeArModel(model('a'), dir)).toBe(name);
    expect((await stat(file)).mtimeMs).toBeGreaterThan(old.getTime() + 60_000);

    const expired = new Date(Date.now() - AR_MODEL_TTL_MS - 1000);
    await utimes(file, expired, expired);
    expect(await findArModel(name, dir)).toBeNull();
    expect(await purgeArModels(dir)).toBe(0);
    expect(await readdir(path.dirname(file))).toEqual([]);
  });

  it('does nothing when no model was ever stored', async () => {
    expect(await purgeArModels(path.join(tmpdir(), 'garage-nie-ma'))).toBe(0);
  });
});

describe('AR model endpoints', () => {
  let ctx: TestCtx;
  beforeAll(async () => {
    ctx = await setup({ AR_MODEL_RATE_LIMIT: '6' });
  });
  afterAll(async () => teardown(ctx));

  const upload = (payload: Buffer, tenant = 'demo', type = 'model/gltf-binary') =>
    ctx.app.inject({
      method: 'POST',
      url: `/api/public/tenants/${tenant}/ar-models`,
      headers: { 'content-type': type },
      payload,
    });

  it('stores a model and serves it publicly, then limits uploads per IP', async () => {
    const body = model('garaz-3x5');
    const r = await upload(body);
    expect(r.statusCode).toBe(201);
    const url = r.json<{ path: string }>().path;
    expect(url).toMatch(/^\/api\/public\/ar-models\/[a-f0-9]{32}\.glb$/);
    const g = await ctx.app.inject(url);
    expect(g.statusCode).toBe(200);
    expect(g.headers['content-type']).toBe('model/gltf-binary');
    expect(g.headers['x-content-type-options']).toBe('nosniff');
    expect(g.rawPayload.equals(body)).toBe(true);

    expect((await upload(Buffer.from('nie glb'))).statusCode).toBe(400);
    expect((await upload(Buffer.from('{}'), 'demo', 'application/json')).statusCode).toBe(400);
    expect((await upload(body, 'nie-ma')).statusCode).toBe(404);
    expect((await upload(Buffer.alloc(AR_MODEL_MAX_BYTES + 1))).statusCode).toBe(413);
    await upload(body);
    expect((await upload(body)).statusCode).toBe(429);
  });

  it('returns 404 for unknown or malformed names', async () => {
    for (const name of [`${'0'.repeat(32)}.glb`, 'x.glb', '..%2F..%2Fetc%2Fpasswd'])
      expect((await ctx.app.inject(`/api/public/ar-models/${name}`)).statusCode).toBe(404);
  });
});
