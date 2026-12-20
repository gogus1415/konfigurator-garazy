import { garageConfigSchema, type GarageConfig } from './schemas.js';

/**
 * Compact, URL-safe encoding of a configuration. Lengths are stored in
 * centimetres to keep the code short and stable. Format version prefix "1".
 */
const TYPE_CODES = { gate: 'g', door: 'd', window: 'w' } as const;
const WALL_CODES = { front: 'f', back: 'b', left: 'l', right: 'r' } as const;
const invert = <T extends Record<string, string>>(o: T) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k])) as Record<string, keyof T>;
const TYPE_FROM = invert(TYPE_CODES);
const WALL_FROM = invert(WALL_CODES);

const cm = (m: number) => Math.round(m * 100);

function toBase64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeConfig(c: GarageConfig): string {
  const payload = [
    cm(c.width),
    cm(c.length),
    cm(c.height),
    c.roof.type === 'gable' ? 'g' : 'm',
    c.roof.slope[0],
    c.wallCladding,
    c.roofCladding,
    c.wallColor,
    c.roofColor,
    c.trimColor,
    c.openings.map((o) => [
      TYPE_CODES[o.type],
      o.model,
      WALL_CODES[o.wall],
      cm(o.x),
      cm(o.width),
      cm(o.height),
    ]),
    c.addons,
  ];
  return '1' + toBase64Url(JSON.stringify(payload));
}

const SLOPES: Record<string, GarageConfig['roof']['slope']> = {
  b: 'back',
  f: 'front',
  l: 'left',
  r: 'right',
};

/** Decode a configuration code; returns null for malformed or invalid input. */
export function decodeConfig(code: string): GarageConfig | null {
  if (!code || code[0] !== '1' || code.length > 4000) return null;
  try {
    const p = JSON.parse(fromBase64Url(code.slice(1))) as unknown[];
    if (!Array.isArray(p) || p.length < 12) return null;
    const openings = (p[10] as unknown[][]).map((o, i) => ({
      id: `o${i + 1}`,
      type: TYPE_FROM[o[0] as string],
      model: o[1],
      wall: WALL_FROM[o[2] as string],
      x: (o[3] as number) / 100,
      width: (o[4] as number) / 100,
      height: (o[5] as number) / 100,
    }));
    const candidate = {
      width: (p[0] as number) / 100,
      length: (p[1] as number) / 100,
      height: (p[2] as number) / 100,
      roof: { type: p[3] === 'g' ? 'gable' : 'mono', slope: SLOPES[p[4] as string] },
      wallCladding: p[5],
      roofCladding: p[6],
      wallColor: p[7],
      roofColor: p[8],
      trimColor: p[9],
      openings,
      addons: p[11],
    };
    const parsed = garageConfigSchema.safeParse(candidate);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
