import {
  CORNERS,
  garageConfigSchema,
  type Annex,
  type GarageConfig,
  type WallInfill,
} from './schemas.js';

/**
 * Compact, URL-safe encoding of a configuration. Lengths are stored in
 * centimetres to keep the code short and stable. Format version prefix "1".
 */
const TYPE_CODES = { gate: 'g', door: 'd', window: 'w' } as const;
const WALL_CODES = { front: 'f', back: 'b', left: 'l', right: 'r' } as const;
const invert = <T extends Record<string, string>>(o: T) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k])) as Record<string, keyof T>;
const INFILL_CODES = { clad: 'c', open: 'o', slats: 's' } as const;
const PRODUCT_CODES = { garage: 'g', carport: 'c', kennel: 'k', shelter: 's' } as const;
const ROOF_CODES = { gable: 'g', mono: 'm', flat: 'f' } as const;
const INFILL_FROM = invert(INFILL_CODES);
const PRODUCT_FROM = invert(PRODUCT_CODES);
const ROOF_FROM = invert(ROOF_CODES);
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

const encodeAnnex = (a: Annex) => [
  WALL_CODES[a.side],
  cm(a.width),
  INFILL_CODES[a.front] + INFILL_CODES[a.back] + INFILL_CODES[a.outer],
];

const decodeAnnex = (a: unknown[]) => ({
  side: WALL_FROM[a[0] as string],
  width: (a[1] as number) / 100,
  front: infillAt(a[2], 0),
  back: infillAt(a[2], 1),
  outer: infillAt(a[2], 2),
});

export function encodeConfig(c: GarageConfig): string {
  const payload: unknown[] = [
    cm(c.width),
    cm(c.length),
    cm(c.height),
    ROOF_CODES[c.roof.type],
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
    // Fields added after the first release; older codes simply omit them.
    PRODUCT_CODES[c.product],
    (['front', 'back', 'left', 'right'] as const).map((w) => INFILL_CODES[c.walls[w]]).join(''),
    c.annex ? encodeAnnex(c.annex) : 0,
    c.house ? WALL_CODES[c.house] : 0,
    c.openingColor ?? 0,
    c.slatColor ?? 0,
  ];
  const extras = [
    c.roof.pitch ?? 0,
    cm(c.roof.frontOverhang ?? 0),
    (c.recesses ?? []).map((r) => [CORNERS.indexOf(r.corner), cm(r.width), cm(r.depth)]),
    (c.moreAnnexes ?? []).map(encodeAnnex),
    c.frameProfile ?? 0,
  ];
  // Only when used, so links of simple garages stay short.
  if (extras.some((e) => (Array.isArray(e) ? e.length : e))) payload.push(...extras);
  return '1' + toBase64Url(JSON.stringify(payload));
}

const SLOPES: Record<string, GarageConfig['roof']['slope']> = {
  b: 'back',
  f: 'front',
  l: 'left',
  r: 'right',
};

function infillAt(s: unknown, i: number): WallInfill | undefined {
  return typeof s === 'string' ? INFILL_FROM[s[i] ?? ''] : undefined;
}

function decodeExtras(p: unknown[]) {
  const walls = p[13];
  const annex = p[14] as unknown[] | 0;
  return {
    product: PRODUCT_FROM[p[12] as string],
    walls: {
      front: infillAt(walls, 0),
      back: infillAt(walls, 1),
      left: infillAt(walls, 2),
      right: infillAt(walls, 3),
    },
    annex: Array.isArray(annex) ? decodeAnnex(annex) : null,
    house: p[15] ? WALL_FROM[p[15] as string] : null,
    openingColor: p[16] ? p[16] : null,
    slatColor: p[17] ? p[17] : null,
    ...(Array.isArray(p[20]) && p[20].length
      ? {
          recesses: (p[20] as number[][]).map((r) => ({
            corner: CORNERS[r[0]!],
            width: r[1]! / 100,
            depth: r[2]! / 100,
          })),
        }
      : {}),
    ...(Array.isArray(p[21]) && p[21].length
      ? { moreAnnexes: (p[21] as unknown[][]).map(decodeAnnex) }
      : {}),
    ...(p[22] ? { frameProfile: p[22] } : {}),
  };
}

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
      roof: {
        type: ROOF_FROM[p[3] as string] ?? 'mono',
        slope: SLOPES[p[4] as string],
        ...(p[18] ? { pitch: p[18] } : {}),
        ...(p[19] ? { frontOverhang: (p[19] as number) / 100 } : {}),
      },
      wallCladding: p[5],
      roofCladding: p[6],
      wallColor: p[7],
      roofColor: p[8],
      trimColor: p[9],
      openings,
      addons: p[11],
      ...(p.length > 12 ? decodeExtras(p) : {}),
    };
    const parsed = garageConfigSchema.safeParse(candidate);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
