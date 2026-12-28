import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Android Scene Viewer downloads the model itself, so it needs a public URL for a while. */
export const AR_MODEL_TTL_MS = 24 * 3600_000;
export const AR_MODEL_MAX_BYTES = 8 * 1024 * 1024;
export const AR_MODEL_MIME = 'model/gltf-binary';
/** All temporary models together; uploads are refused above this. */
const AR_MODELS_QUOTA_BYTES = 500 * 1024 * 1024;

const DIR = 'ar-models';
const FILE_RE = /^[a-f0-9]{32}\.glb$/;

const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a; // "JSON"

/** Self-contained binary glTF 2.0 only: no references to files on other servers. */
export function isSelfContainedGlb(buf: Buffer): boolean {
  if (buf.length < 20) return false;
  if (buf.readUInt32LE(0) !== GLB_MAGIC || buf.readUInt32LE(4) !== 2) return false;
  if (buf.readUInt32LE(8) !== buf.length) return false;
  const jsonLength = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== CHUNK_JSON || 20 + jsonLength > buf.length) return false;
  try {
    const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLength)) as {
      asset?: { version?: unknown };
      buffers?: { uri?: unknown }[];
      images?: { uri?: unknown }[];
    };
    if (json.asset?.version !== '2.0') return false;
    return [...(json.buffers ?? []), ...(json.images ?? [])].every((r) => r.uri === undefined);
  } catch {
    return false;
  }
}

/** Remove expired models; returns the total size of the remaining ones. */
export async function purgeArModels(uploadDir: string, now = Date.now()): Promise<number> {
  const dir = path.join(uploadDir, DIR);
  const names = await readdir(dir).catch(() => [] as string[]);
  let total = 0;
  for (const name of names) {
    const file = path.join(dir, name);
    const s = await stat(file).catch(() => null);
    if (!s) continue;
    if (now - s.mtimeMs > AR_MODEL_TTL_MS) await rm(file, { force: true });
    else total += s.size;
  }
  return total;
}

/**
 * Store a model under its content hash, so reopening AR for the same garage reuses the file
 * (and extends its life). Returns the file name, or null when the storage quota is used up.
 */
export async function storeArModel(buf: Buffer, uploadDir: string): Promise<string | null> {
  const dir = path.join(uploadDir, DIR);
  await mkdir(dir, { recursive: true });
  const name = `${createHash('sha256').update(buf).digest('hex').slice(0, 32)}.glb`;
  const file = path.join(dir, name);
  const used = await purgeArModels(uploadDir);
  const now = new Date();
  const reused = await utimes(file, now, now).then(
    () => true,
    () => false,
  );
  if (reused) return name;
  if (used + buf.length > AR_MODELS_QUOTA_BYTES) return null;
  const tmp = path.join(dir, `${randomUUID()}.tmp`);
  await writeFile(tmp, buf);
  await rename(tmp, file);
  return name;
}

/** Absolute path of a model that exists and has not expired, otherwise null. */
export async function findArModel(name: string, uploadDir: string): Promise<string | null> {
  if (!FILE_RE.test(name)) return null;
  const file = path.resolve(uploadDir, DIR, name);
  const s = await stat(file).catch(() => null);
  return s && Date.now() - s.mtimeMs <= AR_MODEL_TTL_MS ? file : null;
}
