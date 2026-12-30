import { wallLength, wallSegments } from './geometry.js';
import type { Catalog, GarageConfig, Opening, Wall } from './schemas.js';

export interface PlacementQuery {
  wall: Wall;
  width: number;
  height: number;
  sill: number;
  /** Opening being moved; excluded from collision checks. */
  ignoreId?: string;
}

type Interval = [number, number];

const SNAP = 0.05;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;

function sillOf(catalog: Catalog, o: Opening): number {
  return catalog.openings.find((m) => m.id === o.model)?.sill ?? 0;
}

/** Intervals of allowed centre positions for an opening on a wall. */
export function freeIntervals(
  config: GarageConfig,
  catalog: Catalog,
  q: PlacementQuery,
): Interval[] {
  const { cornerGap, openingGap } = catalog.openingLimits;
  // Each straight piece of the wall on its own: nothing spans the corner of a recess.
  let free: Interval[] = wallSegments(config, q.wall)
    .map((g): Interval => [g.s0 + cornerGap + q.width / 2, g.s1 - cornerGap - q.width / 2])
    .filter(([lo, hi]) => lo <= hi + 1e-9);
  for (const other of config.openings) {
    if (other.wall !== q.wall || other.id === q.ignoreId) continue;
    const s = sillOf(catalog, other);
    const verticalOverlap =
      q.sill < s + other.height + openingGap && s < q.sill + q.height + openingGap;
    if (!verticalOverlap) continue;
    const reach = other.width / 2 + q.width / 2 + openingGap;
    const b0 = other.x - reach;
    const b1 = other.x + reach;
    const next: Interval[] = [];
    for (const [a, b] of free) {
      if (b1 <= a || b0 >= b) {
        next.push([a, b]);
        continue;
      }
      if (b0 > a) next.push([a, b0]);
      if (b1 < b) next.push([b1, b]);
    }
    free = next;
  }
  return free;
}

/**
 * Closest valid centre position to `desired`, or null when the opening does not
 * fit anywhere on that wall. Result snaps to 5 cm when the snapped value is valid.
 */
export function placeOpening(
  config: GarageConfig,
  catalog: Catalog,
  q: PlacementQuery,
  desired: number,
): number | null {
  const free = freeIntervals(config, catalog, q);
  let best: number | null = null;
  let bestDist = Infinity;
  for (const [a, b] of free) {
    const c = Math.min(b, Math.max(a, desired));
    const d = Math.abs(c - desired);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  if (best === null) return null;
  const snapped = snap(best);
  const inside = free.some(([a, b]) => snapped >= a - 1e-9 && snapped <= b + 1e-9);
  return Math.round((inside ? snapped : best) * 1000) / 1000;
}

/**
 * Re-clamp all openings after a dimension change. Openings that no longer fit
 * stay (clamped to the wall) so validation can explain the problem instead of
 * silently removing them.
 */
export function reflowOpenings(config: GarageConfig, catalog: Catalog): GarageConfig {
  const placed: Opening[] = [];
  for (const o of config.openings) {
    const partial = { ...config, openings: placed };
    const x = placeOpening(
      partial,
      catalog,
      { wall: o.wall, width: o.width, height: o.height, sill: sillOf(catalog, o) },
      o.x,
    );
    if (x !== null) {
      placed.push({ ...o, x });
    } else {
      const half = Math.max(0, wallLength(config, o.wall) / 2 - o.width / 2);
      placed.push({ ...o, x: Math.min(half, Math.max(-half, o.x)) });
    }
  }
  return { ...config, openings: placed };
}

let counter = 0;
export function newOpeningId(config: GarageConfig): string {
  const taken = new Set(config.openings.map((o) => o.id));
  let id: string;
  do {
    counter += 1;
    id = `o${counter}`;
  } while (taken.has(id));
  return id;
}
