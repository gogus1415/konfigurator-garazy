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
>;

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
  const pitch = config.roof.type === 'gable' ? roof.gablePitchDeg : roof.monoPitchDeg;
  const rise = run * Math.tan(pitch * DEG);
  return clamp(rise, roof.minRise, Math.max(roof.minRise, roof.maxRise));
}

/** Resulting roof pitch in degrees (after rise clamping). */
export function roofPitchDeg(config: GarageConfig, roof: RoofParams): number {
  return Math.atan(roofRise(config, roof) / roofRun(config)) / DEG;
}

/** Height of the roof's underside line (top of wall cladding) at world (x, z). */
export function roofHeightAt(config: GarageConfig, roof: RoofParams, x: number, z: number): number {
  const { width: W, length: L, height: h } = config;
  const rise = roofRise(config, roof);
  if (config.roof.type === 'gable') {
    return h + rise * (1 - Math.min(1, Math.abs(x) / (W / 2)));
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
  wallAreaGross: number;
  openingsArea: number;
  wallAreaNet: number;
  roofArea: number;
  eavesLength: number;
  perimeter: number;
}

export function garageMetrics(config: GarageConfig, roof: RoofParams): GarageMetrics {
  const rise = roofRise(config, roof);
  const run = roofRun(config);
  const slopeLen = Math.hypot(run, rise);
  const wallAreaGross = (['front', 'back', 'left', 'right'] as const).reduce(
    (sum, w) => sum + wallArea(config, roof, w),
    0,
  );
  const openingsArea = config.openings.reduce((s, o) => s + openingArea(o), 0);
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
  return {
    footprint: config.width * config.length,
    roofRise: rise,
    roofPitchDeg: roofPitchDeg(config, roof),
    ridgeHeight: config.height + rise,
    wallAreaGross,
    openingsArea,
    wallAreaNet: Math.max(0, wallAreaGross - openingsArea),
    roofArea,
    eavesLength,
    perimeter: 2 * (config.width + config.length),
  };
}
