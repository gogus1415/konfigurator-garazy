import sharp from 'sharp';

const MAX_W = 720;
const MAX_H = 240;
/** Behind a white logo, so that it stays visible on paper and in the light panel. */
const DARK = '#1E2226';

export const LOGO_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;
export const LOGO_MAX_CHARS = 400_000;

/**
 * Any uploaded logo (PNG, JPG, WebP, SVG) → a small PNG data URL with empty margins removed.
 * Rasterising also means that no script or external reference of an SVG ever reaches a browser.
 */
export async function normalizeLogo(dataUrl: string): Promise<string | null> {
  const m = /^data:image\/(png|jpeg|webp|svg\+xml);base64,([A-Za-z0-9+/]+=*)$/.exec(dataUrl);
  if (!m) return null;
  const input = Buffer.from(m[2]!, 'base64');
  const open = (density?: number) =>
    sharp(input, { limitInputPixels: 40_000_000, ...(density ? { density } : {}) })
      .rotate()
      .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer();
  const isSvg = m[1] === 'svg+xml';
  const decoded = await open(isSvg ? 300 : undefined)
    .catch(() => (isSvg ? open() : null))
    .catch(() => null);
  if (!decoded) return null;
  // trim() refuses single-colour pictures; those are kept as they are.
  const trimmed = await sharp(decoded)
    .trim({ threshold: 12 })
    .toBuffer()
    .catch(() => decoded);
  const small = await sharp(trimmed)
    .resize({ width: MAX_W, height: MAX_H, fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer();
  const out = (await isLightOnTransparent(small))
    ? sharp(await sharp(small).flatten({ background: DARK }).toBuffer()).extend({
        top: 20,
        bottom: 20,
        left: 28,
        right: 28,
        background: DARK,
      })
    : sharp(small);
  // A palette is only for photo-like logos: it shifts flat brand colours slightly.
  const exact = await out.png({ compressionLevel: 9 }).toBuffer();
  const png =
    exact.length <= 120_000
      ? exact
      : await sharp(exact).png({ palette: true, quality: 90, dither: 0 }).toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

async function isLightOnTransparent(png: Buffer): Promise<boolean> {
  const { data, info } = await sharp(png)
    .ensureAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  let sum = 0;
  let solid = 0;
  for (let i = 0; i + 3 < data.length; i += info.channels) {
    if (data[i + 3]! < 128) continue;
    solid++;
    sum += (0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!) / 255;
  }
  const pixels = info.width * info.height;
  return solid > 0 && solid < pixels * 0.98 && sum / solid > 0.85;
}

/** PNG bytes of a stored logo; null for logos given as an external address. */
export function logoBytes(url: string | undefined): Buffer | null {
  return url && LOGO_DATA_URL.test(url)
    ? Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
    : null;
}
