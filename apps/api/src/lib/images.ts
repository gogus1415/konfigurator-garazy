import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';

export interface StoredImage {
  path: string;
  mime: 'image/jpeg' | 'image/png';
  size: number;
  width: number;
  height: number;
}

const MAX_SIDE = 2400;

/**
 * Decode a data URL, normalise orientation, drop all metadata (EXIF, GPS, ICC) and
 * store it under `<uploadDir>/<tenantId>/<yyyy-mm>/<uuid>.<ext>`.
 */
export async function storeDataUrlImage(
  dataUrl: string,
  uploadDir: string,
  tenantId: string,
): Promise<StoredImage> {
  const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(dataUrl);
  if (!m) throw new Error('Unsupported image');
  const input = Buffer.from(m[2]!, 'base64');
  // sharp never copies metadata to the output unless withMetadata() is called.
  const img = sharp(input, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true });
  const png = m[1] === 'png';
  const { data, info } = await (
    png ? img.png({ compressionLevel: 8 }) : img.jpeg({ quality: 85, mozjpeg: true })
  ).toBuffer({ resolveWithObject: true });
  const month = new Date().toISOString().slice(0, 7);
  const rel = path.join(tenantId, month, `${randomUUID()}.${png ? 'png' : 'jpg'}`);
  const abs = path.join(uploadDir, rel);
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, data);
  return {
    path: rel,
    mime: png ? 'image/png' : 'image/jpeg',
    size: data.length,
    width: info.width,
    height: info.height,
  };
}
