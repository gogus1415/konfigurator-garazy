import type {
  Annex,
  Catalog,
  Corner,
  GarageConfig,
  Opening,
  Recess,
  Wall,
  WallInfill,
} from './schemas.js';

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
  Partial<Pick<Catalog['roof'], 'flatPitchDeg' | 'parapet' | 'maxPitchRise'>>;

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
  const chosen = config.roof.pitch;
  if (chosen)
    return clamp(
      run * Math.tan(chosen * DEG),
      roof.minRise,
      Math.max(roof.maxRise, roof.maxPitchRise ?? 0),
    );
  const pitch = config.roof.type === 'gable' ? roof.gablePitchDeg : roof.monoPitchDeg;
  const rise = run * Math.tan(pitch * DEG);
  return clamp(rise, roof.minRise, Math.max(roof.minRise, roof.maxRise));
}

/** Resulting roof pitch in degrees (after rise clamping). */
export function roofPitchDeg(config: GarageConfig, roof: RoofParams): number {
  return Math.atan(roofRise(config, roof) / roofRun(config)) / DEG;
}

/** Pitches offered for the current roof type and whether each fits this size of building. */
export function pitchOptions(
  config: GarageConfig,
  roof: Catalog['roof'],
): { deg: number; fits: boolean }[] {
  if (config.roof.type === 'flat') return [];
  const max = Math.max(roof.maxRise, roof.maxPitchRise);
  return roof.pitches[config.roof.type].map((deg) => {
    const rise = roofRun(config) * Math.tan(deg * DEG);
    return { deg, fits: rise <= max + 1e-6 && rise >= roof.minRise - 1e-6 };
  });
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

/* ---------------------------- recesses ----------------------------- */

const CORNER_WALLS: Record<Corner, ['front' | 'back', 'left' | 'right']> = {
  frontLeft: ['front', 'left'],
  frontRight: ['front', 'right'],
  backLeft: ['back', 'left'],
  backRight: ['back', 'right'],
};

export function cornerWalls(corner: Corner): ['front' | 'back', 'left' | 'right'] {
  return CORNER_WALLS[corner];
}

/** Whether a recess can exist in a corner: both walls are sheet metal and no house stands there. */
export function recessAllowed(
  config: Pick<GarageConfig, 'walls' | 'house'>,
  corner: Corner,
): boolean {
  return CORNER_WALLS[corner].every(
    (w) => config.house !== w && (config.walls?.[w] ?? 'clad') === 'clad',
  );
}

export function recessesOf(config: GarageConfig): Recess[] {
  return (config.recesses ?? []).filter((r) => recessAllowed(config, r.corner));
}

/** Shortest piece of wall that has to stay next to or between recesses. */
export const MIN_WALL_LEFT = 1;

/** Largest recess that fits a corner next to the recesses in the other corners. */
export function recessLimits(
  config: GarageConfig,
  corner: Corner,
): { width: number; depth: number } {
  const [end, side] = CORNER_WALLS[corner];
  let width = config.width - MIN_WALL_LEFT;
  let depth = config.length - MIN_WALL_LEFT;
  for (const r of recessesOf(config)) {
    if (r.corner === corner) continue;
    const [e, s] = CORNER_WALLS[r.corner];
    // Opposite corners share neither wall, but must not meet in the middle either.
    if (e === end || s !== side) width = Math.min(width, config.width - MIN_WALL_LEFT - r.width);
    if (s === side) depth = Math.min(depth, config.length - MIN_WALL_LEFT - r.depth);
  }
  return { width: Math.max(0, width), depth: Math.max(0, depth) };
}

/** Straight piece of a wall between positions s0 and s1, moved inwards by `setback`. */
export interface WallSegment {
  s0: number;
  s1: number;
  setback: number;
}

/** A wall as straight pieces: recessed corners sit further in than the rest. */
export function wallSegments(config: GarageConfig, wall: Wall): WallSegment[] {
  const half = wallLength(config, wall) / 2;
  let lo = -half;
  let hi = half;
  const cut: WallSegment[] = [];
  for (const r of recessesOf(config)) {
    const [end, side] = CORNER_WALLS[r.corner];
    if (end !== wall && side !== wall) continue;
    const alongEnd = end === wall;
    const span = alongEnd ? r.width : r.depth;
    const setback = alongEnd ? r.depth : r.width;
    // Which end of the wall it is, as seen from outside.
    const atStart = alongEnd
      ? (side === 'left') === (wall === 'front')
      : (end === 'back') === (wall === 'left');
    if (atStart) {
      cut.push({ s0: -half, s1: -half + span, setback });
      lo = Math.max(lo, -half + span);
    } else {
      cut.push({ s0: half - span, s1: half, setback });
      hi = Math.min(hi, half - span);
    }
  }
  if (hi - lo > 1e-6) cut.push({ s0: lo, s1: hi, setback: 0 });
  return cut.sort((a, b) => a.s0 - b.s0);
}

/** How far the wall is moved inwards at position `s` (0 outside recesses). */
export function setbackAt(config: GarageConfig, wall: Wall, s: number): number {
  return wallSegments(config, wall).find((g) => s >= g.s0 - 1e-9 && s <= g.s1 + 1e-9)?.setback ?? 0;
}

/** Roof in front of the front wall; not with a flat roof, a house or a canopy there. */
export function frontOverhangOf(config: GarageConfig): number {
  if (config.roof.type === 'flat' || config.house === 'front') return 0;
  if (annexesOf(config).some((a) => a.side === 'front')) return 0;
  return config.roof.frontOverhang ?? 0;
}

/** World (x, z) of a point at position `s` along a wall, `setback` metres inside of it. */
export function wallPoint(
  config: GarageConfig,
  wall: Wall,
  s: number,
  setback = 0,
): { x: number; z: number } {
  const hw = config.width / 2 - setback;
  const hl = config.length / 2 - setback;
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

/* ---------------------------- canopies ----------------------------- */

/** All canopies of a configuration, at most one per side. */
export function annexesOf(config: Pick<GarageConfig, 'annex' | 'moreAnnexes'>): Annex[] {
  const seen = new Set<Wall>();
  return [...(config.annex ? [config.annex] : []), ...(config.moreAnnexes ?? [])].filter(
    (a) => !seen.has(a.side) && !!seen.add(a.side),
  );
}

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Plan extents of the product (body plus canopies), without roof overhangs. */
export function planBounds(config: GarageConfig): Bounds {
  const b = {
    minX: -config.width / 2,
    maxX: config.width / 2,
    minZ: -config.length / 2,
    maxZ: config.length / 2,
  };
  for (const a of annexesOf(config)) {
    if (a.side === 'left') b.minX -= a.width;
    else if (a.side === 'right') b.maxX += a.width;
    else if (a.side === 'back') b.minZ -= a.width;
    else b.maxZ += a.width;
  }
  return b;
}

/** Ground area of a canopy. Front and back canopies also cover the corners of side canopies. */
export function annexRect(config: GarageConfig, annex: Annex): Bounds {
  const hw = config.width / 2;
  const hl = config.length / 2;
  const { minX, maxX } = planBounds(config);
  switch (annex.side) {
    case 'left':
      return { minX: -hw - annex.width, maxX: -hw, minZ: -hl, maxZ: hl };
    case 'right':
      return { minX: hw, maxX: hw + annex.width, minZ: -hl, maxZ: hl };
    case 'front':
      return { minX, maxX, minZ: hl, maxZ: hl + annex.width };
    case 'back':
      return { minX, maxX, minZ: -hl - annex.width, maxZ: -hl };
  }
}

/** The canopy's outer edge as two world points. */
export function annexOuterEdge(
  config: GarageConfig,
  annex: Annex,
): [{ x: number; z: number }, { x: number; z: number }] {
  const r = annexRect(config, annex);
  if (annex.side === 'left' || annex.side === 'right') {
    const x = annex.side === 'left' ? r.minX : r.maxX;
    return [
      { x, z: r.minZ },
      { x, z: r.maxZ },
    ];
  }
  const z = annex.side === 'back' ? r.minZ : r.maxZ;
  return [
    { x: r.minX, z },
    { x: r.maxX, z },
  ];
}

/** The two ends of a canopy with their infill and the direction they face. */
export function annexEnds(annex: Annex): [Wall, WallInfill][] {
  return annex.side === 'left' || annex.side === 'right'
    ? [
        ['front', annex.front],
        ['back', annex.back],
      ]
    : [
        ['left', annex.front],
        ['right', annex.back],
      ];
}

/** Intermediate posts along a canopy's outer edge; front and back leave room to drive in. */
export function annexPosts(config: GarageConfig, annex: Annex): number {
  const [p, q] = annexOuterEdge(config, annex);
  const len = Math.hypot(q.x - p.x, q.z - p.z);
  const side = annex.side === 'left' || annex.side === 'right';
  return side ? postsAlong(len) : Math.max(1, Math.ceil(len / 6 - 1e-6)) - 1;
}

/** Lowest roof underside along a canopy's outer edge (clearance for cars). */
export function annexClearance(
  config: GarageConfig,
  roof: RoofParams,
  annex: Annex | null = config.annex,
): number | null {
  if (!annex) return null;
  return Math.min(
    ...annexOuterEdge(config, annex).map((p) => roofHeightAt(config, roof, p.x, p.z)),
  );
}

/** Height of the top of a wall at position `s`. */
export function wallTopAt(
  config: GarageConfig,
  roof: RoofParams,
  wall: Wall,
  s: number,
  setback = 0,
): number {
  const p = wallPoint(config, wall, s, setback);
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
  const back = setbackAt(config, wall, (s0 + s1) / 2);
  return Math.min(wallTopAt(config, roof, wall, s0, back), wallTopAt(config, roof, wall, s1, back));
}

/** Gross wall area (without subtracting openings). */
export function wallArea(config: GarageConfig, roof: RoofParams, wall: Wall): number {
  const parapet = parapetTop(config, roof);
  let area = 0;
  for (const { s0, s1, setback } of wallSegments(config, wall)) {
    if (parapet !== null && setback === 0) {
      area += (s1 - s0) * parapet;
      continue;
    }
    // Piecewise linear with a possible apex in the middle (gable ends).
    const p = wallPoint(config, wall, s0, setback);
    const q = wallPoint(config, wall, s1, setback);
    area += areaUnderRoof(config, roof, p, q);
  }
  return area;
}

/** Area between the ground and the roof line over a straight plan segment. */
function areaUnderRoof(
  config: GarageConfig,
  roof: RoofParams,
  p: { x: number; z: number },
  q: { x: number; z: number },
): number {
  const h = (a: { x: number; z: number }) => roofHeightAt(config, roof, a.x, a.z);
  const len = Math.hypot(q.x - p.x, q.z - p.z);
  if (p.x * q.x < 0) {
    const mid = { x: 0, z: p.z + ((q.z - p.z) * -p.x) / (q.x - p.x) };
    const a = Math.hypot(mid.x - p.x, mid.z - p.z);
    return (a * (h(p) + h(mid))) / 2 + ((len - a) * (h(mid) + h(q))) / 2;
  }
  return (len * (h(p) + h(q))) / 2;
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
  /** Canopies: footprint, extra roof area, open/clad side areas. */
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

  posts += recessesOf(config).length;

  const cos = run / slopeLen;
  const overhang = frontOverhangOf(config);
  if (overhang > 0) {
    const b = planBounds(config);
    roofArea += ((b.maxX - b.minX) * overhang) / cos;
    if (config.roof.type === 'gable') eavesLength += 2 * overhang;
    else if (config.roof.slope === 'left' || config.roof.slope === 'right') eavesLength += overhang;
  }

  let annexFootprint = 0;
  let annexRoofArea = 0;
  let annexCladArea = 0;
  for (const annex of annexesOf(config)) {
    const r = annexRect(config, annex);
    const plan = (r.maxX - r.minX) * (r.maxZ - r.minZ);
    annexFootprint += plan;
    // Gutters run on along a canopy that continues the eaves.
    const alongEaves =
      annex.side === 'left' || annex.side === 'right'
        ? config.roof.type !== 'gable' &&
          (config.roof.slope === 'front' || config.roof.slope === 'back')
        : config.roof.type === 'gable' ||
          config.roof.slope === 'left' ||
          config.roof.slope === 'right';
    if (alongEaves) eavesLength += annex.width * (config.roof.type === 'gable' ? 2 : 1);
    annexRoofArea += plan / cos;
    const corner = (end: Wall) => ({
      x: end === 'left' ? r.minX : end === 'right' ? r.maxX : 0,
      z: end === 'back' ? r.minZ : end === 'front' ? r.maxZ : 0,
    });
    const [p, q] = annexOuterEdge(config, annex);
    const sides: [WallInfill, number][] = [[annex.outer, areaUnderRoof(config, roof, p, q)]];
    for (const [end, inf] of annexEnds(annex)) {
      const c = corner(end);
      const along = end === 'left' || end === 'right';
      sides.push([
        inf,
        areaUnderRoof(
          config,
          roof,
          along ? { x: c.x, z: r.minZ } : { x: r.minX, z: c.z },
          along ? { x: c.x, z: r.maxZ } : { x: r.maxX, z: c.z },
        ),
      ]);
    }
    for (const [inf, area] of sides) {
      if (inf === 'clad') annexCladArea += area;
      else if (inf === 'slats') slatsArea += area;
    }
    posts += 2 + annexPosts(config, annex);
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
