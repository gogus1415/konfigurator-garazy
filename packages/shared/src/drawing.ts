import {
  annexOuterX,
  parapetTop,
  planBounds,
  postsAlong,
  roofHeightAt,
  wallLength,
  type RoofParams,
} from './geometry.js';
import { WALLS, type Catalog, type GarageConfig, type Wall, type WallInfill } from './schemas.js';

/**
 * Flat technical drawings (elevations and plan) as plain shapes in metres, y up.
 * The renderer (PDF) decides about scale, fonts and line widths.
 */
export type Pt = [number, number];
export type DrawShape =
  | { kind: 'poly'; points: Pt[]; fill?: string; stroke?: 'outline' | 'thin' | 'none' }
  | { kind: 'line'; from: Pt; to: Pt; stroke: 'outline' | 'thin' | 'dashed' };
export interface DrawDim {
  axis: 'h' | 'v';
  from: number;
  to: number;
  /** 1 = nearest to the drawing. Horizontal dims go below, vertical ones to the left. */
  level: 1 | 2;
}
export interface DrawLabel {
  at: Pt;
  text: 'opening' | 'house' | 'front';
  width?: number;
  height?: number;
}
export interface Drawing {
  shapes: DrawShape[];
  dims: DrawDim[];
  labels: DrawLabel[];
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
}

const POST = 0.08;
const SLAT = 0.12;
const SLAT_STEP = 0.18;
const ROOF_EDGE = 0.1;
const GLASS = '#C9D6DE';

function palette(config: GarageConfig, catalog: Catalog) {
  const hex = (id: string | null) =>
    catalog.colors.find((c) => c.id === (id ?? config.wallColor))?.hex ?? '#C8CCD0';
  return {
    wall: hex(config.wallColor),
    roof: hex(config.roofColor),
    trim: hex(config.trimColor),
    opening: hex(config.openingColor),
    slat: hex(config.slatColor),
  };
}

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** Walls that have their own elevation (the side at the house has none). */
export function drawnWalls(config: GarageConfig): Wall[] {
  return WALLS.filter((w) => w !== config.house);
}

/** One side seen from outside; x grows to the right as the viewer sees it. */
export function elevation(config: GarageConfig, catalog: Catalog, wall: Wall): Drawing {
  const roof: RoofParams = catalog.roof;
  const c = palette(config, catalog);
  const shapes: DrawShape[] = [];
  const gableEnd = wall === 'front' || wall === 'back';
  const half = wallLength(config, wall) / 2;
  // Viewer's x → world: front sees +x to the right, back sees it mirrored; same for the sides.
  const sign = wall === 'front' || wall === 'left' ? 1 : -1;
  const plan = planBounds(config);
  const top = parapetTop(config, roof);
  const heightAt = (x: number, z: number) => roofHeightAt(config, roof, x, z);

  /** Highest and lowest roof line over the depth of the building at viewer position s. */
  const profile = (s: number) => {
    const depth = gableEnd ? [plan.minZ, 0, plan.maxZ] : [plan.minX, 0, plan.maxX];
    return Math.max(
      ...depth.map((d) => (gableEnd ? heightAt(sign * s, d) : heightAt(d, sign * s))),
    );
  };
  const planeX = { left: -config.width / 2, right: config.width / 2, front: 0, back: 0 }[wall];
  const planeZ = { front: config.length / 2, back: -config.length / 2, left: 0, right: 0 }[wall];
  const wallTop = (s: number) =>
    top ?? (gableEnd ? heightAt(sign * s, planeZ) : heightAt(planeX, sign * s));

  const fillArea = (s0: number, s1: number, infill: WallInfill, yTop: (s: number) => number) => {
    const mid = s0 < 0 && s1 > 0 ? [0] : [];
    const crest = [s1, ...mid, s0].map((s): Pt => [s, yTop(s)]);
    if (infill === 'clad') {
      shapes.push({ kind: 'poly', points: [[s0, 0], [s1, 0], ...crest], fill: c.wall });
      const cladding = catalog.claddings.find((x) => x.id === config.wallCladding);
      const step = cladding?.profile === 'softline' ? 0.35 : 0.2;
      if (cladding?.orientation === 'vertical') {
        for (let s = s0 + step; s < s1 - 0.02; s += step)
          shapes.push({ kind: 'line', from: [s, 0], to: [s, yTop(s)], stroke: 'thin' });
      } else {
        const low = Math.min(yTop(s0), yTop(s1));
        for (let y = step; y < low - 0.02; y += step)
          shapes.push({ kind: 'line', from: [s0, y], to: [s1, y], stroke: 'thin' });
      }
      return;
    }
    if (infill === 'slats') {
      const low = Math.min(yTop(s0), yTop(s1));
      for (let y = 0.06; y + SLAT <= low; y += SLAT_STEP)
        shapes.push({
          kind: 'poly',
          points: rect(s0, y, s1, y + SLAT),
          fill: c.slat,
          stroke: 'thin',
        });
    }
    // Front and back span freely; long sides get intermediate posts, as in the 3D model.
    const n = gableEnd ? 0 : postsAlong(s1 - s0);
    for (let i = 0; i <= n + 1; i++) {
      const s = s0 + ((s1 - s0) * i) / (n + 1);
      const x0 = Math.min(s1 - POST, Math.max(s0, s - POST / 2));
      shapes.push({ kind: 'poly', points: rect(x0, 0, x0 + POST, yTop(s)), fill: c.trim });
    }
  };

  // Side canopy: next to the wall in the end views, in front of or behind it from the sides.
  const annex = config.annex;
  const annexX = annexOuterX(config);
  let minS = -half;
  let maxS = half;
  if (annex && annexX !== null && gableEnd) {
    const outer = sign * annexX;
    const inner = Math.sign(outer) * half;
    minS = Math.min(minS, outer);
    maxS = Math.max(maxS, outer);
    fillArea(Math.min(outer, inner), Math.max(outer, inner), annex[wall as 'front' | 'back'], (s) =>
      heightAt(sign * s, planeZ),
    );
  }

  // Roof surface visible above the wall, and its edge.
  const cuts = [...new Set([minS, ...(minS < 0 && maxS > 0 ? [0] : []), maxS])];
  if (top === null) {
    const over = 0.1;
    const at = (s: number): Pt => {
      const inside = Math.min(maxS, Math.max(minS, s));
      return [s, profile(inside)];
    };
    const upper = cuts.map((s, i) => at(i === 0 ? s - over : i === cuts.length - 1 ? s + over : s));
    const lowerAt = (s: number) =>
      annex && !gableEnd && annex.side === wall
        ? heightAt(annexX!, sign * s)
        : Math.min(wallTop(Math.min(half, Math.max(-half, s))), profile(s));
    const lower = cuts.map((s, i): Pt => [
      i === 0 ? s - over : i === cuts.length - 1 ? s + over : s,
      gableEnd ? wallTop(s) : lowerAt(s),
    ]);
    fillArea(-half, half, config.walls[wall], wallTop);
    shapes.push({
      kind: 'poly',
      points: [...lower, ...upper.map(([x, y]): Pt => [x, y + ROOF_EDGE]).reverse()],
      fill: c.roof,
    });
  } else {
    fillArea(-half, half, config.walls[wall], wallTop);
    shapes.push({
      kind: 'poly',
      points: rect(-half - 0.03, top - 0.12, half + 0.03, top + 0.03),
      fill: c.trim,
    });
  }

  const labels: DrawLabel[] = [];
  const openings = config.openings.filter((o) => o.wall === wall).sort((a, b) => a.x - b.x);
  for (const o of openings) {
    const model = catalog.openings.find((m) => m.id === o.model);
    const y0 = model?.sill ?? 0;
    const y1 = y0 + o.height;
    const x0 = o.x - o.width / 2;
    const x1 = o.x + o.width / 2;
    shapes.push({
      kind: 'poly',
      points: rect(x0, y0, x1, y1),
      fill: o.type === 'window' ? GLASS : c.opening,
      stroke: 'outline',
    });
    if (o.type === 'window') {
      shapes.push({ kind: 'line', from: [o.x, y0], to: [o.x, y1], stroke: 'thin' });
    } else if (o.type === 'door') {
      shapes.push({
        kind: 'poly',
        points: rect(x1 - 0.16, y0 + 0.98, x1 - 0.06, y0 + 1.04),
        fill: '#FFFFFF',
        stroke: 'thin',
      });
    } else if (model?.gateKind === 'doubleWing') {
      shapes.push({ kind: 'line', from: [o.x, y0], to: [o.x, y1], stroke: 'outline' });
    } else {
      const n = Math.max(3, Math.round(o.height / 0.5));
      for (let i = 1; i < n; i++) {
        const y = y0 + (o.height * i) / n;
        shapes.push({ kind: 'line', from: [x0, y], to: [x1, y], stroke: 'thin' });
      }
    }
    labels.push({
      // Clear of the door handle; under a window, which is often narrower than the text.
      at: [o.x, o.type === 'window' ? y0 - 0.24 : y0 + o.height * (o.type === 'door' ? 0.72 : 0.5)],
      text: 'opening',
      width: o.width,
      height: o.height,
    });
  }

  // The canopy's outer side stands in front of the garage wall.
  if (annex && annexX !== null && !gableEnd && annex.side === wall)
    fillArea(-half, half, annex.outer, (s) => heightAt(annexX, sign * s));

  shapes.push({ kind: 'line', from: [minS - 0.2, 0], to: [maxS + 0.2, 0], stroke: 'outline' });

  const crest = top ?? Math.max(...cuts.map(profile));
  const dims: DrawDim[] = [];
  const marks = [-half, ...openings.flatMap((o) => [o.x - o.width / 2, o.x + o.width / 2]), half];
  if (openings.length)
    for (let i = 1; i < marks.length; i++)
      if (marks[i]! - marks[i - 1]! > 0.02)
        dims.push({ axis: 'h', from: marks[i - 1]!, to: marks[i]!, level: 1 });
  const total = openings.length ? 2 : 1;
  dims.push({ axis: 'h', from: -half, to: half, level: total });
  if (minS < -half) dims.push({ axis: 'h', from: minS, to: -half, level: total });
  if (maxS > half) dims.push({ axis: 'h', from: half, to: maxS, level: total });
  dims.push({ axis: 'v', from: 0, to: config.height, level: 1 });
  if (crest - config.height > 0.02) dims.push({ axis: 'v', from: 0, to: crest, level: 2 });

  return {
    shapes,
    dims,
    labels,
    bounds: { minX: minS, maxX: maxS, minY: 0, maxY: crest + ROOF_EDGE },
  };
}

/** Plan seen from above; the front wall is at the bottom. */
export function planView(config: GarageConfig): Drawing {
  const b = planBounds(config);
  const hw = config.width / 2;
  const hl = config.length / 2;
  const T = 0.08;
  const shapes: DrawShape[] = [
    { kind: 'poly', points: rect(-hw, -hl, hw, hl), fill: '#F6F7F8', stroke: 'thin' },
  ];
  const dims: DrawDim[] = [
    { axis: 'h', from: -hw, to: hw, level: 1 },
    { axis: 'v', from: -hl, to: hl, level: 1 },
  ];
  const labels: DrawLabel[] = [];
  /** Band along a wall between positions s0 and s1 (seen from outside), y up = towards the back. */
  const band = (wall: Wall, s0: number, s1: number, t0: number, t1: number): Pt[] => {
    switch (wall) {
      case 'front':
        return rect(s0, -hl + t0, s1, -hl + t1);
      case 'back':
        return rect(-s1, hl - t1, -s0, hl - t0);
      case 'left':
        return rect(-hw + t0, -s1, -hw + t1, -s0);
      case 'right':
        return rect(hw - t1, s0, hw - t0, s1);
    }
  };
  for (const wall of drawnWalls(config)) {
    const half = wallLength(config, wall) / 2;
    const infill = config.walls[wall];
    if (infill === 'open') {
      const n = wall === 'left' || wall === 'right' ? postsAlong(2 * half) : 0;
      for (let i = 0; i <= n + 1; i++) {
        const s = Math.min(half - T, Math.max(-half, -half + (2 * half * i) / (n + 1) - T / 2));
        shapes.push({ kind: 'poly', points: band(wall, s, s + T, 0, T), fill: '#1E2226' });
      }
      continue;
    }
    shapes.push({
      kind: 'poly',
      points: band(wall, -half, half, 0, T),
      fill: infill === 'slats' ? '#9AA1A8' : '#1E2226',
      stroke: 'none',
    });
    for (const o of config.openings.filter((x) => x.wall === wall)) {
      const s0 = o.x - o.width / 2;
      const s1 = o.x + o.width / 2;
      shapes.push({
        kind: 'poly',
        points: band(wall, s0, s1, -0.01, T + 0.01),
        fill: o.type === 'window' ? GLASS : '#FFFFFF',
        stroke: 'thin',
      });
    }
  }
  if (config.roof.type === 'gable')
    shapes.push({ kind: 'line', from: [0, -hl + 0.8], to: [0, hl], stroke: 'dashed' });
  if (config.annex) {
    const outer = annexOuterX(config)!;
    const [x0, x1] = [
      Math.min(outer, Math.sign(outer) * hw),
      Math.max(outer, Math.sign(outer) * hw),
    ];
    shapes.push({ kind: 'poly', points: rect(x0, -hl, x1, hl), stroke: 'thin' });
    const n = postsAlong(config.length);
    for (let i = 0; i <= n + 1; i++) {
      const y = Math.min(hl - T, Math.max(-hl, -hl + (config.length * i) / (n + 1) - T / 2));
      const x = outer < 0 ? outer : outer - T;
      shapes.push({ kind: 'poly', points: rect(x, y, x + T, y + T), fill: '#1E2226' });
    }
    dims.push({ axis: 'h', from: x0, to: x1, level: 1 });
  }
  const bounds = { minX: b.minX, maxX: b.maxX, minY: -hl, maxY: hl };
  if (config.house) {
    const D = 0.7;
    const h =
      { front: [-hw, -hl - D, hw, -hl], back: [-hw, hl, hw, hl + D] }[
        config.house as 'front' | 'back'
      ] ?? (config.house === 'left' ? [-hw - D, -hl, -hw, hl] : [hw, -hl, hw + D, hl]);
    shapes.push({
      kind: 'poly',
      points: rect(h[0]!, h[1]!, h[2]!, h[3]!),
      fill: '#C9CDD2',
      stroke: 'thin',
    });
    labels.push({ at: [(h[0]! + h[2]!) / 2, (h[1]! + h[3]!) / 2], text: 'house' });
    bounds.minX = Math.min(bounds.minX, h[0]!);
    bounds.maxX = Math.max(bounds.maxX, h[2]!);
    bounds.minY = Math.min(bounds.minY, h[1]!);
    bounds.maxY = Math.max(bounds.maxY, h[3]!);
  }
  labels.push({ at: [0, -hl + 0.45], text: 'front' });
  return { shapes, dims, labels, bounds };
}
