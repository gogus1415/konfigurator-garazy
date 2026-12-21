import type { Catalog, GarageConfig, Opening, Wall } from './schemas.js';

/**
 * Shared geometry conventions (metres):
 * - x axis: width, front wall seen from outside has +x on the right
 * - z axis: length, front wall (main gate wall) at z = +length/2
 * - y axis: up, ground at y = 0
 * A position `s` along a wall is measured from the wall centre, positive to the
 * right as seen by a person standing outside and facing that wall.
 */

export type RoofParams = Pick<
  Catalog['roof'],
  'gablePitchDeg' | 'monoPitchDeg' | 'minRise' | 'maxRise'
> &
  Partial<Pick<Catalog['roof'], 'flatPitchDeg' | 'parapet'>>;

export const FLAT_PITCH_DEG = 3;
export const PARAPET = 0.2;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const DEG = Math.PI / 180;

/** Horizontal distance covered by one roof slope. */
export function roofRun(config: GarageConfig): number {
  if (config.roof.type === 'gable') return config.width / 2;
  return config.roof.slope === 'front' || config.roof.slope === 'back'
    ? config.length
    : config.width;
}

/** Vertical rise of the roof above the eave height. */
export function roofRise(config: GarageConfig, roof: RoofParams): number {
  const run = roofRun(config);
  if (config.roof.type === 'flat')
    return run * Math.tan((roof.flatPitchDeg ?? FLAT_PITCH_DEG) * DEG);
  const pitch = config.roof.type === 'gable' ? roof.gablePitchDeg : roof.monoPitchDeg;
  const rise = run * Math.tan(pitch * DEG);
  return clamp(rise, roof.minRise, Math.max(roof.minRise, roof.maxRise));
}

/** Resulting roof pitch in degrees (after rise clamping). */
export function roofPitchDeg(config: GarageConfig, roof: RoofParams): number {
  return Math.atan(roofRise(config, roof) / roofRun(config)) / DEG;
}

/**
 * Height of the roof's underside line (top of wall cladding) at world (x, z).
 * Outside the walls the roof planes continue linearly (used for a side canopy).
 */
export function roofHeightAt(config: GarageConfig, roof: RoofParams, x: number, z: number): number {
  const { width: W, length: L, height: h } = config;
  const rise = roofRise(config, roof);
  if (config.roof.type === 'gable') {
    return h + rise * (1 - Math.abs(x) / (W / 2));
  }
  switch (config.roof.slope) {
    case 'back':
      return h + (rise * (z + L / 2)) / L;
    case 'front':
      return h + (rise * (L / 2 - z)) / L;
    case 'left':
      return h + (rise * (x + W / 2)) / W;
    case 'right':
      return h + (rise * (W / 2 - x)) / W;
  }
}

export function wallLength(config: GarageConfig, wall: Wall): number {
  return wall === 'front' || wall === 'back' ? config.width : config.length;
}

/** World (x, z) of a point at position `s` along a wall. */
export function wallPoint(config: GarageConfig, wall: Wall, s: number): { x: number; z: number } {
  const hw = config.width / 2;
  const hl = config.length / 2;
  switch (wall) {
    case 'front':
      return { x: s, z: hl };
    case 'back':
      return { x: -s, z: -hl };
    case 'left':
      return { x: -hw, z: s };
    case 'right':
      return { x: hw, z: -s };
  }
}

/** Top of the parapet (attic) for flat roofs, null otherwise. Walls are clad up to it. */
export function parapetTop(config: GarageConfig, roof: RoofParams): number | null {
  if (config.roof.type !== 'flat') return null;
  return config.height + roofRise(config, roof) + (roof.parapet ?? PARAPET);
}

/** World x of the canopy's outer edge, or null without a canopy. */
export function annexOuterX(config: GarageConfig): number | null {
  if (!config.annex) return null;
  const hw = config.width / 2;
  return config.annex.side === 'left' ? -hw - config.annex.width : hw + config.annex.width;
}

/** Lowest roof underside along the canopy's outer edge (clearance for cars). */
export function annexClearance(config: GarageConfig, roof: RoofParams): number | null {
  const x = annexOuterX(config);
  if (x === null) return null;
  const L = config.length / 2;
  return Math.min(roofHeightAt(config, roof, x, -L), roofHeightAt(config, roof, x, L));
}

/** Height of the top of a wall at position `s`. */
export function wallTopAt(config: GarageConfig, roof: RoofParams, wall: Wall, s: number): number {
  const p = wallPoint(config, wall, s);
  return roofHeightAt(config, roof, p.x, p.z);
}

/** Lowest wall top over the span [s0, s1]; roof lines are piecewise linear and concave. */
export function minWallTop(
  config: GarageConfig,
  roof: RoofParams,
  wall: Wall,
  s0: number,
  s1: number,
): number {
  return Math.min(wallTopAt(config, roof, wall, s0), wallTopAt(config, roof, wall, s1));
}

/** Gross wall area (without subtracting openings). */
export function wallArea(config: GarageConfig, roof: RoofParams, wall: Wall): number {
  const len = wallLength(config, wall);
  const parapet = parapetTop(config, roof);
  if (parapet !== null) return len * parapet;
  const a = wallTopAt(config, roof, wall, -len / 2);
  const b = wallTopAt(config, roof, wall, len / 2);
  const mid = wallTopAt(config, roof, wall, 0);
  // Piecewise linear with a possible apex in the middle (gable ends).
  return (len / 2) * ((a + mid) / 2) + (len / 2) * ((mid + b) / 2);
}

export function openingArea(o: Pick<Opening, 'width' | 'height'>): number {
  return o.width * o.height;
}

export interface GarageMetrics {
  footprint: number;
  roofRise: number;
  roofPitchDeg: number;
  ridgeHeight: number;
  /** Area of clad walls (sheet metal), without subtracting openings. */
  wallAreaGross: number;
  openingsArea: number;
  wallAreaNet: number;
  /** Area of walls filled with slats (kennels, woodsheds), incl. the canopy's sides. */
  slatsArea: number;
  roofArea: number;
  eavesLength: number;
  perimeter: number;
  /** Side canopy: footprint, extra roof area, open/clad side areas. */
  annexFootprint: number;
  annexRoofArea: number;
  annexCladArea: number;
  /** Posts standing free (open or slat walls, canopy edge). */
  posts: number;
}

const WALL_LIST = ['front', 'back', 'left', 'right'] as const;
export const POST_SPACING = 3;

/** Intermediate posts along a free span (corner posts not included). */
export function postsAlong(len: number): number {
  return Math.max(1, Math.ceil(len / POST_SPACING)) - 1;
}

export function garageMetrics(config: GarageConfig, roof: RoofParams): GarageMetrics {
  const rise = roofRise(config, roof);
  const run = roofRun(config);
  const slopeLen = Math.hypot(run, rise);
  const infill = config.walls ?? { front: 'clad', back: 'clad', left: 'clad', right: 'clad' };
  let wallAreaGross = 0;
  let slatsArea = 0;
  for (const w of WALL_LIST) {
    if (config.house === w) continue;
    const a = wallArea(config, roof, w);
    if (infill[w] === 'clad') wallAreaGross += a;
    else if (infill[w] === 'slats') slatsArea += a;
  }
  const openingsArea = config.openings
    .filter((o) => infill[o.wall] === 'clad')
    .reduce((s, o) => s + openingArea(o), 0);
  let roofArea: number;
  let eavesLength: number;
  if (config.roof.type === 'gable') {
    roofArea = 2 * slopeLen * config.length;
    eavesLength = 2 * config.length;
  } else {
    const across =
      config.roof.slope === 'front' || config.roof.slope === 'back' ? config.width : config.length;
    roofArea = slopeLen * across;
    eavesLength = across;
  }

  // Corner posts where a non-clad wall meets another wall (never at the house),
  // plus intermediate posts along non-clad side walls; front and back span freely.
  let posts = 0;
  const open = (w: (typeof WALL_LIST)[number]) => infill[w] !== 'clad' && config.house !== w;
  const corners: [(typeof WALL_LIST)[number], (typeof WALL_LIST)[number]][] = [
    ['front', 'left'],
    ['front', 'right'],
    ['back', 'left'],
    ['back', 'right'],
  ];
  for (const [a, b] of corners) {
    if (config.house === a || config.house === b) continue;
    if (open(a) || open(b)) posts++;
  }
  for (const w of ['left', 'right'] as const) if (open(w)) posts += postsAlong(config.length);

  let annexFootprint = 0;
  let annexRoofArea = 0;
  let annexCladArea = 0;
  const annex = config.annex;
  if (annex) {
    annexFootprint = annex.width * config.length;
    const x = annexOuterX(config)!;
    const inner = annex.side === 'left' ? -config.width / 2 : config.width / 2;
    const hz = config.length / 2;
    const hIn =
      (roofHeightAt(config, roof, inner, hz) + roofHeightAt(config, roof, inner, -hz)) / 2;
    const hOut = (roofHeightAt(config, roof, x, hz) + roofHeightAt(config, roof, x, -hz)) / 2;
    annexRoofArea = Math.hypot(annex.width, hIn - hOut) * config.length;
    const endArea = (annex.width * (hIn + hOut)) / 2;
    const sideArea = config.length * hOut;
    for (const [inf, area] of [
      [annex.front, endArea],
      [annex.back, endArea],
      [annex.outer, sideArea],
    ] as const) {
      if (inf === 'clad') annexCladArea += area;
      else if (inf === 'slats') slatsArea += area;
    }
    posts += 2 + postsAlong(config.length);
  }

  return {
    footprint: config.width * config.length,
    roofRise: rise,
    roofPitchDeg: roofPitchDeg(config, roof),
    ridgeHeight: config.height + rise,
    wallAreaGross,
    openingsArea,
    wallAreaNet: Math.max(0, wallAreaGross - openingsArea),
    slatsArea,
    roofArea,
    eavesLength,
    perimeter: 2 * (config.width + config.length),
    annexFootprint,
    annexRoofArea,
    annexCladArea,
    posts,
  };
}

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Plan extents of the product (body plus side canopy), without roof overhangs. */
export function planBounds(config: GarageConfig): Bounds {
  const hw = config.width / 2;
  const hl = config.length / 2;
  const b = { minX: -hw, maxX: hw, minZ: -hl, maxZ: hl };
  const x = annexOuterX(config);
  if (x !== null) {
    if (x < 0) b.minX = x;
    else b.maxX = x;
  }
  return b;
}
