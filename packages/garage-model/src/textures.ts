import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three';

/**
 * Procedural textures. Everything is generated from code, so the configurator
 * downloads zero bytes of texture data and the look stays crisp at any size.
 * Surfaces carry UVs in metres; each texture sets `repeat` = 1 / period.
 */

export type Profile = 'trapezoid' | 'softline' | 'tile' | 'seam' | 'sandwich' | 'ribs' | 'flat';
export type Orientation = 'horizontal' | 'vertical';

/** Profile period in metres. */
export const PROFILE_PERIOD: Record<Profile, { u: number; v: number }> = {
  trapezoid: { u: 0.137, v: 0.137 },
  softline: { u: 0.25, v: 0.25 },
  tile: { u: 0.18, v: 0.35 },
  seam: { u: 0.5, v: 0.5 },
  sandwich: { u: 1, v: 1 },
  ribs: { u: 0.333, v: 0.333 },
  flat: { u: 1, v: 1 },
};

function smoothstep(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Height (0..1) of a trapezoidal rib at phase p ∈ [0, 1). */
function trapezoidHeight(p: number): number {
  // bottom flat 0..0.42, rise 0.42..0.55, top 0.55..0.8, fall 0.8..0.93
  if (p < 0.42) return 0;
  if (p < 0.55) return smoothstep(0.42, 0.55, p);
  if (p < 0.8) return 1;
  if (p < 0.93) return 1 - smoothstep(0.8, 0.93, p);
  return 0;
}

/** Softline: wide smooth panel with a narrow shadow groove and faint micro ribs. */
function softlineHeight(p: number): number {
  const groove = 1 - smoothstep(0.9, 0.94, p) + smoothstep(0.96, 1.0, p);
  const micro = 0.04 * Math.sin(p * Math.PI * 2 * 6);
  return Math.min(1, groove) * 0.9 + micro;
}

/** Standing seam: flat tray with one narrow upright fold. */
function seamHeight(p: number): number {
  return smoothstep(0.94, 0.96, p) - smoothstep(0.98, 1, p);
}

/** Insulated wall panel: fine lines and a joint every metre. */
function sandwichHeight(p: number): number {
  const joint = 1 - smoothstep(0.965, 0.975, p) + smoothstep(0.985, 0.995, p);
  const line = (p * 10) % 1;
  return joint * 0.85 + 0.15 * (smoothstep(0, 0.12, line) - smoothstep(0.88, 1, line));
}

/** Insulated roof panel: wide flats between high trapezoidal ribs. */
function ribsHeight(p: number): number {
  return smoothstep(0.74, 0.82, p) - smoothstep(0.92, 1, p);
}

const HEIGHT_1D = {
  trapezoid: trapezoidHeight,
  softline: softlineHeight,
  seam: seamHeight,
  sandwich: sandwichHeight,
  ribs: ribsHeight,
} as const;

const STRENGTH: Record<Exclude<Profile, 'flat'>, number> = {
  trapezoid: 6,
  softline: 3.5,
  tile: 5,
  seam: 2.4,
  sandwich: 1.6,
  ribs: 6,
};

/** Roof tile sheet: cosine wave across, stepped course along the slope. */
function tileHeight(pu: number, pv: number): number {
  const across = 0.5 - 0.5 * Math.cos(pu * Math.PI * 2);
  // Course: slowly rising, then a sharp step at the bottom edge of each tile row.
  const along = pv < 0.88 ? pv / 0.88 : 1 - smoothstep(0.88, 0.97, pv);
  return 0.55 * across + 0.45 * along * (0.6 + 0.4 * across);
}

const cache = new Map<string, DataTexture>();

function makeTexture(
  key: string,
  size: [number, number],
  fill: (data: Uint8Array, w: number, h: number) => void,
  colorSpace: typeof SRGBColorSpace | typeof NoColorSpace,
  repeat: [number, number],
): DataTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const [w, h] = size;
  const data = new Uint8Array(w * h * 4);
  fill(data, w, h);
  const tex = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.colorSpace = colorSpace;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.name = key;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

/** Tangent-space normal map for a sheet profile. */
export function profileNormalMap(profile: Profile, orientation: Orientation): DataTexture | null {
  if (profile === 'flat') return null;
  const period = PROFILE_PERIOD[profile];
  const key = `normal:${profile}:${orientation}`;
  const W = 128;
  const H = 128;
  const strength = STRENGTH[profile];

  const height = (u: number, v: number): number => {
    if (profile === 'tile') return tileHeight(u, v);
    const p = orientation === 'horizontal' ? v : u;
    return HEIGHT_1D[profile](p);
  };

  // For 1-D profiles the texture is constant along one axis; repeat only the other.
  const repeat: [number, number] =
    profile === 'tile'
      ? [1 / period.u, 1 / period.v]
      : orientation === 'horizontal'
        ? [1, 1 / period.v]
        : [1 / period.u, 1];

  return makeTexture(
    key,
    [W, H],
    (data, w, h) => {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = x / w;
          const v = y / h;
          const du = 1 / w;
          const dv = 1 / h;
          const hx = (height((u + du) % 1, v) - height((u - du + 1) % 1, v)) / 2;
          const hy = (height(u, (v + dv) % 1) - height(u, (v - dv + 1) % 1)) / 2;
          let nx = -hx * strength;
          let ny = -hy * strength;
          let nz = 1;
          const len = Math.hypot(nx, ny, nz);
          nx /= len;
          ny /= len;
          nz /= len;
          const i = (y * w + x) * 4;
          data[i] = Math.round((nx * 0.5 + 0.5) * 255);
          data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
          data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
          data[i + 3] = 255;
        }
      }
    },
    NoColorSpace,
    repeat,
  );
}

/* ---------------------------- wood grain ----------------------------- */

function hash(x: number, y: number, seed: number): number {
  let h = x * 374761393 + y * 668265263 + seed * 2147483647;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number, seed: number, wrapX: number, wrapY: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const g = (ix: number, iy: number) =>
    hash(((ix % wrapX) + wrapX) % wrapX, ((iy % wrapY) + wrapY) % wrapY, seed);
  const a = g(x0, y0);
  const b = g(x0 + 1, y0);
  const c = g(x0, y0 + 1);
  const d = g(x0 + 1, y0 + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Tileable wood-grain colour map (≈1.2 m × 0.6 m per tile, horizontal grain). */
export function woodMap(baseHex: string, grainHex: string): DataTexture {
  const base = hexToRgb(baseHex);
  const grain = hexToRgb(grainHex);
  return makeTexture(
    `wood:${baseHex}:${grainHex}`,
    [256, 256],
    (data, w, h) => {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = x / w;
          const v = y / h;
          // Stretched noise along u gives long fibres; rings via sine of warped v.
          const warp = valueNoise(u * 4, v * 6, 7, 4, 6) * 2.6;
          const rings = 0.5 + 0.5 * Math.sin((v * 30 + warp) * Math.PI * 2);
          const fibre = valueNoise(u * 96, v * 128, 3, 96, 128);
          const blotch = valueNoise(u * 3, v * 3, 11, 3, 3);
          let k = 0.42 * Math.pow(rings, 4) + 0.22 * fibre + 0.18 * blotch;
          k = Math.min(1, Math.max(0, k));
          const i = (y * w + x) * 4;
          for (let ch = 0; ch < 3; ch++) {
            data[i + ch] = Math.round(base[ch]! + (grain[ch]! - base[ch]!) * k);
          }
          data[i + 3] = 255;
        }
      }
    },
    SRGBColorSpace,
    [1 / 1.2, 1 / 0.6],
  );
}

/** Drop cached textures (tests, hot reload). */
export function disposeTextureCache(): void {
  for (const t of cache.values()) t.dispose();
  cache.clear();
}
