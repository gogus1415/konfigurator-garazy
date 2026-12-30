import type { Object3D } from 'three';
import {
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Shape,
  ShapeGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import {
  annexEnds,
  annexesOf,
  annexOuterEdge,
  annexPosts,
  annexRect,
  cornerWalls,
  frontOverhangOf,
  minWallTop,
  parapetTop,
  postsAlong,
  recessesOf,
  roofHeightAt,
  wallPoint,
  roofPitchDeg,
  roofRise,
  setbackAt,
  wallLength,
  wallSegments,
  wallTopAt,
  type Catalog,
  type CatalogColor,
  type Annex,
  type Cladding,
  type GarageConfig,
  type Opening,
  type Wall,
  type WallInfill,
  type WallSegment,
} from '@garage/shared';
import { beam, beamMatrix, box, flipped, quad, sharedUnitBox, type V3 } from './helpers.js';
import { MaterialLibrary } from './materials.js';

export const WALLS: Wall[] = ['front', 'back', 'left', 'right'];

/** Constants of the visual model (metres). */
export const MODEL = {
  eaveOverhang: 0.14,
  gableOverhang: 0.08,
  roofThickness: 0.035,
  wallInset: 0.025,
  cornerTrim: 0.075,
  trimThickness: 0.012,
  frameWidth: 0.05,
  frameDepth: 0.035,
  leafInset: 0.03,
  gutterRadius: 0.065,
  downpipeRadius: 0.04,
} as const;

export interface BuildOptions {
  /** Shared across rebuilds; created internally when omitted. */
  materials?: MaterialLibrary;
  /** Skip the inner steel frame (lighter exports). */
  frame?: boolean;
  /** 0 = closed, 1 = open. */
  open?: number;
  /** Context objects that are not part of the product (house facade). Default true. */
  context?: boolean;
}

export interface GarageModel {
  root: Group;
  /** Groups of each opening, keyed by opening id (for picking and dragging). */
  openings: Map<string, Group>;
  setOpen(t: number): void;
  /** Dispose geometries owned by this build (materials stay in the library). */
  dispose(): void;
}

interface Ctx {
  config: GarageConfig;
  catalog: Catalog;
  mats: MaterialLibrary;
  wallColor: CatalogColor;
  openingColor: CatalogColor;
  slatColor: CatalogColor;
  roofColor: CatalogColor;
  trimColor: CatalogColor;
  addons: Set<string>;
  animators: ((t: number) => void)[];
}

function findColor(catalog: Catalog, id: string): CatalogColor {
  return (
    catalog.colors.find((c) => c.id === id) ??
    catalog.colors[0] ?? {
      id: 'fallback',
      name: { pl: '—' },
      code: null,
      hex: '#A9AEB2',
      finish: 'galvanized',
    }
  );
}

function addonKinds(config: GarageConfig, catalog: Catalog): Set<string> {
  const kinds = new Set<string>();
  for (const id of config.addons) {
    const a = catalog.addons.find((x) => x.id === id);
    if (a) kinds.add(a.kind);
  }
  return kinds;
}

/** Position and orientation of a wall's local frame (x along wall, +z outward). */
export function wallFrame(
  config: GarageConfig,
  wall: Wall,
  setback = 0,
): { position: V3; rotationY: number } {
  const hw = config.width / 2 - setback;
  const hl = config.length / 2 - setback;
  switch (wall) {
    case 'front':
      return { position: [0, 0, hl], rotationY: 0 };
    case 'back':
      return { position: [0, 0, -hl], rotationY: Math.PI };
    case 'left':
      return { position: [-hw, 0, 0], rotationY: -Math.PI / 2 };
    case 'right':
      return { position: [hw, 0, 0], rotationY: Math.PI / 2 };
  }
}

function sillOf(ctx: Ctx, o: Opening): number {
  return ctx.catalog.openings.find((m) => m.id === o.model)?.sill ?? 0;
}

/* ------------------------------------------------------------------ */
/* Walls                                                               */
/* ------------------------------------------------------------------ */

type Infill = WallInfill | 'house';

export function infillOf(config: GarageConfig, wall: Wall): Infill {
  if (config.house === wall) return 'house';
  return config.walls?.[wall] ?? 'clad';
}

type Hole = [a: number, b: number, y0: number, y1: number];

interface PanelSpec {
  name: string;
  position: V3;
  rotationY: number;
  /** Vertices of the top edge, left to right: (s, y). The top must be concave. */
  top: [number, number][];
  infill: 'clad' | 'slats';
  holes: Hole[];
  /** Bottom of the panel (slats start a little above the ground). */
  bottom?: number;
  /** Inside face in the sheet colour (canopy walls are seen from both sides). */
  paintedInside?: boolean;
}

export const SLAT = { height: 0.12, gap: 0.06, thickness: 0.022, start: 0.06 } as const;

/** Interval of s where the concave polyline `top` reaches at least `y`, or null. */
export function spanAbove(top: [number, number][], y: number): [number, number] | null {
  let left: number | null = null;
  let right: number | null = null;
  for (let i = 0; i < top.length; i++) {
    const [s, h] = top[i]!;
    if (h >= y) {
      if (i === 0) left = s;
      else {
        const [sp, hp] = top[i - 1]!;
        left = hp >= y ? sp : sp + ((y - hp) / (h - hp)) * (s - sp);
      }
      break;
    }
  }
  for (let i = top.length - 1; i >= 0; i--) {
    const [s, h] = top[i]!;
    if (h >= y) {
      if (i === top.length - 1) right = s;
      else {
        const [sn, hn] = top[i + 1]!;
        right = hn >= y ? sn : s + ((h - y) / (h - hn)) * (sn - s);
      }
      break;
    }
  }
  if (left === null || right === null || right - left < 0.02) return null;
  return [left, right];
}

/** Subtract intervals from [a, b]. */
function subtract(a: number, b: number, cuts: [number, number][]): [number, number][] {
  let parts: [number, number][] = [[a, b]];
  for (const [c0, c1] of cuts) {
    const next: [number, number][] = [];
    for (const [p0, p1] of parts) {
      if (c1 <= p0 || c0 >= p1) next.push([p0, p1]);
      else {
        if (c0 > p0) next.push([p0, c0]);
        if (c1 < p1) next.push([c1, p1]);
      }
    }
    parts = next;
  }
  return parts.filter(([p0, p1]) => p1 - p0 > 0.04);
}

/** Horizontal slats with gaps filling the area under `top`, avoiding holes. */
function slatBoards(top: [number, number][], holes: Hole[], mat: Material, z = 0): Mesh[] {
  const out: Mesh[] = [];
  const step = SLAT.height + SLAT.gap;
  for (let y0 = SLAT.start; ; y0 += step) {
    const y1 = y0 + SLAT.height;
    const span = spanAbove(top, y1 + 0.01);
    if (!span) break;
    const cuts = holes
      .filter(([, , hy0, hy1]) => y0 < hy1 && hy0 < y1)
      .map(([ha, hb]) => [ha, hb] as [number, number]);
    for (const [a, b] of subtract(span[0], span[1], cuts)) {
      const m = beam(
        [a, (y0 + y1) / 2, z],
        [b, (y0 + y1) / 2, z],
        SLAT.height,
        mat,
        SLAT.thickness,
      );
      m.name = 'slat';
      out.push(m);
    }
  }
  return out;
}

function wallCladding(ctx: Ctx): Cladding {
  return (
    ctx.catalog.claddings.find((c) => c.id === ctx.config.wallCladding) ??
    ctx.catalog.claddings.find((c) => c.surface === 'wall')!
  );
}

/** A vertical infill panel (sheet cladding or slats) in its own local frame. */
function buildPanel(ctx: Ctx, spec: PanelSpec): Group {
  const g = new Group();
  g.name = spec.name;
  g.position.set(...spec.position);
  g.rotation.y = spec.rotationY;
  const pts = spec.top;
  if (spec.infill === 'slats') {
    g.add(...slatBoards(pts, spec.holes, ctx.mats.boards(ctx.slatColor), -SLAT.thickness / 2));
    return g;
  }
  const bottom = spec.bottom ?? 0;
  const shape = new Shape();
  shape.moveTo(pts[0]![0], bottom);
  shape.lineTo(pts[pts.length - 1]![0], bottom);
  for (let i = pts.length - 1; i >= 0; i--) shape.lineTo(pts[i]![0], pts[i]![1]);
  shape.closePath();
  for (const [a, b, y0, y1] of spec.holes) {
    const hole = new Shape();
    hole.moveTo(a, y0);
    hole.lineTo(a, y1);
    hole.lineTo(b, y1);
    hole.lineTo(b, y0);
    hole.closePath();
    shape.holes.push(hole);
  }
  const outerGeo = new ShapeGeometry(shape);
  const outer = new Mesh(outerGeo, ctx.mats.claddingSheet(ctx.wallColor, wallCladding(ctx)));
  outer.name = spec.name.replace('-group', '');
  outer.castShadow = true;
  outer.receiveShadow = true;
  const inner = new Mesh(
    flipped(outerGeo),
    spec.paintedInside ? outer.material : ctx.mats.interior(false),
  );
  inner.position.z = -MODEL.wallInset;
  inner.name = spec.name.replace('-group', '-inner');
  inner.receiveShadow = true;
  g.add(outer, inner);
  return g;
}

/** Top edge of a wall as (s, y) vertices: roof line, apex, or the parapet. */
function wallTopLine(
  ctx: Ctx,
  wall: Wall,
  forCladding: boolean,
  segment?: WallSegment,
): [number, number][] {
  const { config, catalog } = ctx;
  const len = wallLength(config, wall);
  const { s0, s1, setback } = segment ?? { s0: -len / 2, s1: len / 2, setback: 0 };
  const parapet = parapetTop(config, catalog.roof);
  if (parapet !== null && forCladding && setback === 0) {
    return [
      [s0, parapet],
      [s1, parapet],
    ];
  }
  const apex =
    config.roof.type === 'gable' &&
    (wall === 'front' || wall === 'back') &&
    s0 < -1e-6 &&
    s1 > 1e-6;
  return (apex ? [s0, 0, s1] : [s0, s1]).map(
    (s) => [s, wallTopAt(config, catalog.roof, wall, s, setback)] as [number, number],
  );
}

function buildWall(ctx: Ctx, wall: Wall): Group | null {
  const infill = infillOf(ctx.config, wall);
  if (infill === 'house' || infill === 'open') return null;
  const parts = wallSegments(ctx.config, wall).map((seg) =>
    buildWallSegment(ctx, wall, seg, infill === 'clad'),
  );
  if (parts.length === 1) return parts[0]!;
  const g = new Group();
  g.name = `wall-group:${wall}`;
  g.userData.wall = wall;
  g.add(...parts);
  return g;
}

function buildWallSegment(ctx: Ctx, wall: Wall, seg: WallSegment, clad: boolean): Group {
  const { config, catalog } = ctx;
  const { s0, s1, setback } = seg;
  const roof = catalog.roof;
  const top = wallTopLine(ctx, wall, clad, seg);

  // Holes: clamp to the wall and skip any that would overlap an accepted hole,
  // so invalid configurations still render (validation explains the issue).
  const holes: Hole[] = [];
  for (const o of config.openings.filter((x) => x.wall === wall && x.x > s0 && x.x < s1)) {
    if (!clad && o.type !== 'door') continue;
    const sill = sillOf(ctx, o);
    const a = Math.max(s0 + 0.02, o.x - o.width / 2);
    const b = Math.min(s1 - 0.02, o.x + o.width / 2);
    const t = Math.min(sill + o.height, minWallTop(config, roof, wall, a, b) - 0.02);
    if (b - a < 0.05 || t - sill < 0.05) continue;
    const clash = holes.some(([a2, b2, y0, y1]) => a < b2 && a2 < b && sill < y1 && y0 < t);
    if (clash) continue;
    // Slats stop at the door frame.
    holes.push(clad ? [a, b, sill, t] : [a - 0.05, b + 0.05, sill, t + 0.05]);
  }

  const f = wallFrame(config, wall, setback);
  const g = buildPanel(ctx, {
    name: `wall-group:${wall}`,
    position: f.position,
    rotationY: f.rotationY,
    top,
    infill: clad ? 'clad' : 'slats',
    holes,
  });
  g.userData.wall = wall;

  if (clad && (parapetTop(config, roof) === null || setback > 0)) {
    // Flashing along the top edge of the wall (hides the joint under the roof).
    const band = 0.075;
    const z = MODEL.trimThickness;
    for (let i = 0; i < top.length - 1; i++) {
      const [sa, ya] = top[i]!;
      const [sb, yb] = top[i + 1]!;
      const geo = quad(
        [
          [sa, ya - band, z],
          [sb, yb - band, z],
          [sb, yb, z],
          [sa, ya, z],
        ],
        [
          [sa, 0],
          [sb, 0],
          [sb, band],
          [sa, band],
        ],
        [0, 0, 1],
      );
      const m = new Mesh(geo, ctx.mats.trim(ctx.trimColor));
      m.name = 'wall-top-trim';
      m.castShadow = true;
      g.add(m);
    }
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* Open structure: posts, beams, fascia, side canopy, house            */
/* ------------------------------------------------------------------ */

export const POST = { size: 0.08, beam: 0.1 } as const;

function post(ctx: Ctx, x: number, z: number, top: number): Mesh {
  const s = POST.size;
  const m = beam([x, 0, z], [x, top, z], s, ctx.mats.trim(ctx.trimColor));
  m.name = 'post';
  return m;
}

/** Beam under the roof line between two world points (y = roof underside). */
function topBeam(ctx: Ctx, a: V3, b: V3, name = 'top-beam'): Mesh {
  const h = POST.beam;
  const m = beam(
    [a[0], a[1] - h / 2, a[2]],
    [b[0], b[1] - h / 2, b[2]],
    h,
    ctx.mats.trim(ctx.trimColor),
    POST.size,
  );
  m.name = name;
  return m;
}

/** Posts, beams and fascias wherever a wall is not clad. */
function buildStructure(ctx: Ctx): Group {
  const { config, catalog } = ctx;
  const roof = catalog.roof;
  const g = new Group();
  g.name = 'structure';
  const hw = config.width / 2;
  const hl = config.length / 2;
  const inset = POST.size / 2;
  const h = (x: number, z: number) => roofHeightAt(config, roof, x, z);
  const parapet = parapetTop(config, roof);

  /** Beam (or parapet fascia) along the outer line where there is no wall under it. */
  const roofEdge = (wall: Wall, seg: WallSegment): Object3D[] => {
    const f = wallFrame(config, wall);
    const top = wallTopLine(ctx, wall, false, seg);
    if (parapet !== null) {
      // Flat roof: a clad fascia band from just under the roof up to the parapet.
      return [
        buildPanel(ctx, {
          name: `fascia-group:${wall}`,
          paintedInside: true,
          position: f.position,
          rotationY: f.rotationY,
          top: top.map(([s]) => [s, parapet] as [number, number]),
          infill: 'clad',
          holes: [],
          bottom: Math.min(...top.map(([, y]) => y)) - 0.14,
        }),
      ];
    }
    const toWorld = (s: number, y: number): V3 => {
      const p = wallPoint(config, wall, s, inset);
      return [p.x, y, p.z];
    };
    const beams: Object3D[] = [];
    for (let i = 0; i < top.length - 1; i++) {
      const [sa, ya] = top[i]!;
      const [sb, yb] = top[i + 1]!;
      beams.push(topBeam(ctx, toWorld(sa, ya), toWorld(sb, yb)));
    }
    return beams;
  };

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const a = infillOf(config, sz > 0 ? 'front' : 'back');
      const b = infillOf(config, sx > 0 ? 'right' : 'left');
      if (a === 'house' || b === 'house' || (a === 'clad' && b === 'clad')) continue;
      const x = sx * (hw - inset);
      const z = sz * (hl - inset);
      g.add(post(ctx, x, z, h(x, z)));
    }
  }

  // Recessed corners: a post carries the roof where the walls step back.
  for (const { corner } of recessesOf(config)) {
    const [end, side] = cornerWalls(corner);
    const x = (side === 'right' ? 1 : -1) * (hw - inset);
    const z = (end === 'front' ? 1 : -1) * (hl - inset);
    g.add(post(ctx, x, z, h(x, z)));
  }

  for (const wall of WALLS) {
    const infill = infillOf(config, wall);
    if (infill === 'house') continue;
    if (infill === 'clad') {
      for (const seg of wallSegments(config, wall))
        if (seg.setback > 0) g.add(...roofEdge(wall, { ...seg, setback: 0 }));
      continue;
    }
    if (wall === 'left' || wall === 'right') {
      const sx = wall === 'right' ? 1 : -1;
      const n = postsAlong(config.length);
      for (let i = 1; i <= n; i++) {
        const z = -hl + (config.length * i) / (n + 1);
        g.add(post(ctx, sx * (hw - inset), z, h(sx * (hw - inset), z)));
      }
    }
    const len = wallLength(config, wall);
    g.add(...roofEdge(wall, { s0: -len / 2, s1: len / 2, setback: 0 }));
  }
  return g;
}

/** Canopy under the extended roof: posts, edge beams and infills of its outer sides. */
function buildAnnex(ctx: Ctx, annex: Annex): Group {
  const { config, catalog } = ctx;
  const g = new Group();
  g.name = 'annex';
  const r = annexRect(config, annex);
  const inset = POST.size / 2;
  const sideways = annex.side === 'left' || annex.side === 'right';
  const h = (x: number, z: number) => roofHeightAt(config, catalog.roof, x, z);
  const inside = (v: number, lo: number, hi: number) =>
    Math.min(hi - inset, Math.max(lo + inset, v));
  /** Plan point kept half a post inside the canopy, on the roof line. */
  const at = (x: number, z: number): V3 => {
    const px = inside(x, r.minX, r.maxX);
    const pz = inside(z, r.minZ, r.maxZ);
    return [px, h(px, pz), pz];
  };
  /** Points where the roof line bends (the ridge) between two plan points. */
  const line = (p: { x: number; z: number }, q: { x: number; z: number }) =>
    config.roof.type === 'gable' && p.x * q.x < -1e-6 ? [p, { x: 0, z: p.z }, q] : [p, q];
  const beams = (p: { x: number; z: number }, q: { x: number; z: number }) => {
    const pts = line(p, q);
    for (let i = 0; i < pts.length - 1; i++)
      g.add(topBeam(ctx, at(pts[i]!.x, pts[i]!.z), at(pts[i + 1]!.x, pts[i + 1]!.z), 'annex-beam'));
  };

  const [p, q] = annexOuterEdge(config, annex);
  const n = annexPosts(config, annex);
  for (let i = 0; i <= n + 1; i++) {
    const k = i / (n + 1);
    const [x, y, z] = at(p.x + (q.x - p.x) * k, p.z + (q.z - p.z) * k);
    g.add(post(ctx, x, z, y));
  }
  beams(p, q);

  if (config.roof.type === 'flat') {
    const y = Math.min(h(p.x, p.z), h(q.x, q.z)) - 0.02;
    const e = 0.05;
    const m = beam(
      sideways ? [p.x, y, p.z - e] : [p.x - e, y, p.z],
      sideways ? [q.x, y, q.z + e] : [q.x + e, y, q.z],
      0.18,
      ctx.mats.trim(ctx.trimColor),
      0.03,
    );
    m.name = 'annex-fascia';
    g.add(m);
  }

  /** Infill panel facing `wall`, along the line p–q. */
  const infill = (
    name: string,
    wall: Wall,
    kind: WallInfill,
    from: { x: number; z: number },
    to: { x: number; z: number },
  ) => {
    if (kind === 'open') return;
    const f = wallFrame(config, wall);
    // Local s: +x at the front, -x at the back, +z on the left, -z on the right.
    const toS = (a: { x: number; z: number }) =>
      ({ front: a.x, back: -a.x, left: a.z, right: -a.z })[wall];
    const top = line(from, to).map((a) => [toS(a), h(a.x, a.z)] as [number, number]);
    g.add(
      buildPanel(ctx, {
        name,
        paintedInside: true,
        position: wall === 'front' || wall === 'back' ? [0, 0, from.z] : [from.x, 0, 0],
        rotationY: f.rotationY,
        top: top.sort((a, b) => a[0] - b[0]),
        infill: kind,
        holes: [],
      }),
    );
  };
  infill('annex-outer-group', annex.side, annex.outer, p, q);
  for (const [end, kind] of annexEnds(annex)) {
    const [from, to] = sideways
      ? [
          { x: r.minX, z: end === 'front' ? r.maxZ : r.minZ },
          { x: r.maxX, z: end === 'front' ? r.maxZ : r.minZ },
        ]
      : [
          { x: end === 'left' ? r.minX : r.maxX, z: r.minZ },
          { x: end === 'left' ? r.minX : r.maxX, z: r.maxZ },
        ];
    beams(from!, to!);
    infill(`annex-${end}-group`, end, kind, from!, to!);
  }
  return g;
}

/** Plastered facade of the neighbouring house (context only, not exported to AR). */
function buildHouse(ctx: Ctx): Group | null {
  const { config } = ctx;
  const wall = config.house;
  if (!wall) return null;
  const g = new Group();
  g.name = 'context:house';
  g.userData.context = true;
  const f = wallFrame(config, wall);
  g.position.set(...f.position);
  g.rotation.y = f.rotationY;
  const len = wallLength(config, wall);
  const top = wallTopLine(ctx, wall, true);
  const maxTop = Math.max(...top.map(([, y]) => y));
  const height = Math.max(3.4, maxTop + 0.9);
  const extra = 1.6;
  const depth = 0.4;
  const w = len + 2 * extra;
  g.add(
    box([w, height, depth], [0, height / 2, depth / 2 + 0.005], ctx.mats.plaster(), 'house-wall'),
  );
  g.add(
    box(
      [w + 0.01, 0.35, depth + 0.02],
      [0, 0.175, depth / 2 + 0.005],
      ctx.mats.concrete(),
      'house-plinth',
    ),
  );
  // Flashing where the roof meets the facade.
  const flash = ctx.mats.trim(ctx.trimColor);
  for (let i = 0; i < top.length - 1; i++) {
    const [sa, ya] = top[i]!;
    const [sb, yb] = top[i + 1]!;
    const m = beam([sa, ya + 0.08, -0.02], [sb, yb + 0.08, -0.02], 0.12, flash, 0.03);
    m.name = 'house-flashing';
    g.add(m);
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* Roof                                                                */
/* ------------------------------------------------------------------ */

interface Slope {
  /** Unit vector (x, z) pointing downhill. */
  d: [number, number];
  /** Unit vector (x, z) across the slope. */
  a: [number, number];
  /** Range of downhill coordinate covered by the sheet (including overhang). */
  pd: [number, number];
  /** Range of the downhill coordinate inside the walls. */
  pdInner: [number, number];
  /** Range across (including overhang). */
  pa: [number, number];
  paInner: [number, number];
  /** Height of the roof line at downhill coordinate pd. */
  y: (pd: number) => number;
}

function sideOf(v: [number, number]): Wall {
  if (v[0] > 0.5) return 'right';
  if (v[0] < -0.5) return 'left';
  return v[1] > 0 ? 'front' : 'back';
}

function slopes(config: GarageConfig, catalog: Catalog): Slope[] {
  const { width: W, length: L, height: h } = config;
  const rise = roofRise(config, catalog.roof);
  const flat = config.roof.type === 'flat';
  // Flat roofs sit inside the parapet; no overhang at the house either.
  const over = (v: [number, number], base: number) =>
    flat ? -0.03 : config.house === sideOf(v) ? 0 : base;
  // The roof continues over canopies and the front overhang.
  const annexes = annexesOf(config);
  const ahead = frontOverhangOf(config);
  const ext = (v: [number, number]) => {
    const side = sideOf(v);
    const annex = annexes.find((a) => a.side === side);
    if (annex) return annex.width + (flat ? 0.08 : 0);
    return side === 'front' ? ahead : 0;
  };
  const neg = (v: [number, number]): [number, number] => [-v[0], -v[1]];
  const eo = MODEL.eaveOverhang;
  const go = MODEL.gableOverhang;
  const acrossRange = (a: [number, number], across: number): [number, number] => [
    -(across / 2 + over(neg(a), go) + ext(neg(a))),
    across / 2 + over(a, go) + ext(a),
  ];
  if (config.roof.type === 'gable') {
    const run = W / 2;
    const y = (pd: number) => h + rise * (1 - pd / run);
    return (
      [
        [
          [-1, 0],
          [0, 1],
        ],
        [
          [1, 0],
          [0, -1],
        ],
      ] as [number, number][][]
    ).map(([d, a]) => ({
      d: d!,
      a: a!,
      pd: [0, run + over(d!, eo) + ext(d!)] as [number, number],
      pdInner: [0, run] as [number, number],
      pa: acrossRange(a!, L),
      paInner: [-L / 2, L / 2] as [number, number],
      y,
    }));
  }
  const dirs: Record<GarageConfig['roof']['slope'], [number, number]> = {
    back: [0, -1],
    front: [0, 1],
    left: [-1, 0],
    right: [1, 0],
  };
  const d = dirs[config.roof.slope];
  const along = d[0] === 0 ? L : W;
  const across = d[0] === 0 ? W : L;
  const a: [number, number] = [-d[1], d[0]];
  return [
    {
      d,
      a,
      pd: [-(along / 2 + over(neg(d), eo) + ext(neg(d))), along / 2 + over(d, eo) + ext(d)],
      pdInner: [-along / 2, along / 2],
      pa: acrossRange(a, across),
      paInner: [-across / 2, across / 2],
      y: (pd: number) => h + rise * (1 - (pd + along / 2) / along),
    },
  ];
}

function slopePoint(s: Slope, pd: number, pa: number, lift = 0): V3 {
  return [s.d[0] * pd + s.a[0] * pa, s.y(pd) + lift, s.d[1] * pd + s.a[1] * pa];
}

function buildRoof(ctx: Ctx): Group {
  const { config, catalog, mats } = ctx;
  const g = new Group();
  g.name = 'roof';
  const cladding =
    catalog.claddings.find((c) => c.id === config.roofCladding) ??
    catalog.claddings.find((c) => c.surface === 'roof')!;
  const sheet = mats.claddingSheet(ctx.roofColor, cladding);
  const under = mats.interior(ctx.addons.has('felt'));
  const trim = mats.trim(ctx.trimColor);
  const t = MODEL.roofThickness;
  const pitch = (roofPitchDeg(config, catalog.roof) * Math.PI) / 180;
  const flat = config.roof.type === 'flat';

  for (const s of slopes(config, catalog)) {
    const [d0, d1] = s.pd;
    const [a0, a1] = s.pa;
    const slopeLen = (pd: number) => (s.pd[1] - pd) / Math.cos(pitch);
    const corners: [V3, V3, V3, V3] = [
      slopePoint(s, d0, a0, t),
      slopePoint(s, d0, a1, t),
      slopePoint(s, d1, a1, t),
      slopePoint(s, d1, a0, t),
    ];
    const uvs: [[number, number], [number, number], [number, number], [number, number]] = [
      [a0, slopeLen(d0)],
      [a1, slopeLen(d0)],
      [a1, 0],
      [a0, 0],
    ];
    const top = new Mesh(quad(corners, uvs, [0, 1, 0]), sheet);
    top.name = 'roof-sheet';
    top.castShadow = true;
    top.receiveShadow = true;
    const bottomCorners = corners.map((p) => [p[0], p[1] - t, p[2]]) as [V3, V3, V3, V3];
    const bottom = new Mesh(quad(bottomCorners, uvs, [0, -1, 0]), under);
    bottom.name = 'roof-under';
    bottom.receiveShadow = true;
    g.add(top, bottom);

    if (ctx.addons.has('skylights')) {
      g.add(...buildSkylights(ctx, s, slopeLen));
    }

    // Flat roofs hide behind the parapet: no visible edge trims or gutters.
    if (flat) continue;

    // Verge trims along both sloped edges.
    for (const pa of [a0, a1]) {
      const hi = slopePoint(s, d0, pa, t / 2);
      const lo = slopePoint(s, d1, pa, t / 2);
      const m = beam(hi, lo, 0.1, trim, 0.02);
      m.name = 'verge-trim';
      g.add(m);
    }

    // Eave: gutter or drip flashing.
    const eaveA = slopePoint(s, d1, a0, 0);
    const eaveB = slopePoint(s, d1, a1, 0);
    if (ctx.addons.has('gutters')) {
      g.add(...buildGutter(ctx, s, eaveA, eaveB));
    } else {
      const m = beam(eaveA, eaveB, 0.06, trim, 0.02);
      m.name = 'drip-trim';
      g.add(m);
    }

    // Mono roofs: flashing along the high edge.
    if (config.roof.type === 'mono') {
      const m = beam(slopePoint(s, d0, a0, t / 2), slopePoint(s, d0, a1, t / 2), 0.1, trim, 0.025);
      m.name = 'top-trim';
      g.add(m);
    }
  }

  const parapet = parapetTop(config, catalog.roof);
  if (parapet !== null) g.add(buildCoping(ctx, parapet));

  if (config.roof.type === 'gable') {
    // Ridge cap: two narrow flashings bent over the ridge.
    const ext = (side: Wall) =>
      annexesOf(config).find((a) => a.side === side)?.width ??
      (side === 'front' ? frontOverhangOf(config) : 0);
    const half = config.length / 2 + MODEL.gableOverhang + 0.01;
    const z0 = -(half + ext('back'));
    const z1 = half + ext('front');
    const yr = config.height + roofRise(config, catalog.roof) + t + 0.006;
    for (const side of [-1, 1]) {
      const w = 0.13;
      const dx = Math.cos(pitch) * w;
      const dy = Math.sin(pitch) * w;
      const geo = quad(
        [
          [0, yr, z0],
          [0, yr, z1],
          [side * dx, yr - dy, z1],
          [side * dx, yr - dy, z0],
        ],
        [
          [0, 0],
          [z1 - z0, 0],
          [z1 - z0, w],
          [0, w],
        ],
        [0, 1, 0],
      );
      const cap = new Mesh(geo, trim);
      cap.name = 'ridge-cap';
      cap.castShadow = true;
      g.add(cap);
    }
  }
  return g;
}

/** Capping flashing on top of the parapet, around the whole building. */
function buildCoping(ctx: Ctx, y: number): Group {
  const { config } = ctx;
  const g = new Group();
  g.name = 'coping';
  const trim = ctx.mats.trim(ctx.trimColor);
  const hw = config.width / 2;
  const hl = config.length / 2;
  const w = 0.09;
  const th = 0.025;
  const o = 0.015;
  for (const wall of WALLS) {
    if (infillOf(config, wall) === 'house') continue;
    const len = wallLength(config, wall) + 2 * o;
    const along = wall === 'front' || wall === 'back';
    const sign = wall === 'front' || wall === 'right' ? 1 : -1;
    const c: V3 = along
      ? [0, y + th / 2, sign * (hl + o - w / 2)]
      : [sign * (hw + o - w / 2), y + th / 2, 0];
    g.add(box(along ? [len, th, w] : [w, th, len], c, trim, 'coping'));
    // Front lip of the coping.
    const lip: V3 = along ? [0, y - 0.03, sign * (hl + o)] : [sign * (hw + o), y - 0.03, 0];
    g.add(box(along ? [len, 0.06, 0.012] : [0.012, 0.06, len], lip, trim, 'coping'));
  }
  return g;
}

function buildGutter(ctx: Ctx, s: Slope, a: V3, b: V3): Object3D[] {
  const trim = ctx.mats.trim(ctx.trimColor);
  const r = MODEL.gutterRadius;
  const out: Object3D[] = [];
  const dir = new Vector3(b[0] - a[0], 0, b[2] - a[2]);
  const len = dir.length();
  // Half-pipe gutter hanging just outside the eave line, axis along the eave.
  const geo = new CylinderGeometry(r, r, len, 16, 1, true, Math.PI / 2, Math.PI);
  geo.rotateZ(-Math.PI / 2).rotateX(-Math.PI / 2);
  const gutter = new Mesh(geo, ctx.mats.trimDouble(ctx.trimColor));
  gutter.name = 'gutter';
  const mid = new Vector3((a[0] + b[0]) / 2, a[1] - r * 0.6, (a[2] + b[2]) / 2);
  mid.x += s.d[0] * r * 0.8;
  mid.z += s.d[1] * r * 0.8;
  gutter.position.copy(mid);
  gutter.rotation.y = Math.atan2(-dir.z, dir.x);
  gutter.castShadow = true;
  out.push(gutter);

  // Downpipes at both ends, just outside the wall corners.
  const ahead = frontOverhangOf(ctx.config);
  // A roof reaching out over the entrance: its downpipe still comes down along the wall.
  const eaveOut = sideOf(s.d) === 'front' ? ahead : 0;
  for (const end of [0, 1]) {
    const facing: [number, number] = end === 0 ? [-s.a[0], -s.a[1]] : s.a;
    const inset = MODEL.gableOverhang + 0.12 + (sideOf(facing) === 'front' ? ahead : 0);
    const p = new Vector3().lerpVectors(new Vector3(...a), new Vector3(...b), end);
    const along = dir
      .clone()
      .normalize()
      .multiplyScalar(end === 0 ? inset : -inset);
    p.add(along);
    const outward = new Vector3(s.d[0], 0, s.d[1]);
    const top = p.clone().add(outward.clone().multiplyScalar(r * 0.8));
    top.y = mid.y - r * 0.5;
    const wallX = outward.clone().multiplyScalar(-(MODEL.eaveOverhang - 0.07 + eaveOut));
    const bendTop = top
      .clone()
      .add(new Vector3(0, -0.18 - 0.12 * eaveOut, 0))
      .add(wallX);
    const bottom = new Vector3(bendTop.x, 0.18, bendTop.z);
    const shoe = bottom.clone().add(outward.clone().multiplyScalar(0.09)).setY(0.08);
    const rr = MODEL.downpipeRadius;
    out.push(
      pipe(top, bendTop, rr, trim),
      pipe(bendTop, bottom, rr, trim),
      pipe(bottom, shoe, rr, trim),
    );
  }
  return out;
}

function pipe(a: Vector3, b: Vector3, r: number, mat: Material): Mesh {
  const len = a.distanceTo(b);
  const geo = new CylinderGeometry(r, r, len + r * 0.8, 12, 1, false);
  const m = new Mesh(geo, mat);
  m.position.addVectors(a, b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3().subVectors(b, a).normalize());
  m.castShadow = true;
  m.name = 'downpipe';
  return m;
}

function buildSkylights(ctx: Ctx, s: Slope, slopeLen: (pd: number) => number): Mesh[] {
  const out: Mesh[] = [];
  const across = s.paInner[1] - s.paInner[0];
  const count = Math.max(1, Math.round(across / 2.2));
  const w = 0.9;
  const [d0, d1] = s.pdInner;
  const pdA = d0 + (d1 - d0) * 0.12;
  const pdB = d1 - (d1 - d0) * 0.12;
  for (let i = 0; i < count; i++) {
    const c = s.paInner[0] + (across * (i + 0.5)) / count;
    const lift = MODEL.roofThickness + 0.004;
    const geo = quad(
      [
        slopePoint(s, pdA, c - w / 2, lift),
        slopePoint(s, pdA, c + w / 2, lift),
        slopePoint(s, pdB, c + w / 2, lift),
        slopePoint(s, pdB, c - w / 2, lift),
      ],
      [
        [c - w / 2, slopeLen(pdA)],
        [c + w / 2, slopeLen(pdA)],
        [c + w / 2, slopeLen(pdB)],
        [c - w / 2, slopeLen(pdB)],
      ],
      [0, 1, 0],
    );
    const m = new Mesh(geo, ctx.mats.polycarbonate());
    m.name = 'skylight';
    out.push(m);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Trims                                                               */
/* ------------------------------------------------------------------ */

function buildCornerTrims(ctx: Ctx): Group {
  const { config, catalog } = ctx;
  const g = new Group();
  g.name = 'corner-trims';
  const recesses = recessesOf(config);
  const trim = ctx.mats.trim(ctx.trimColor);
  const w = MODEL.cornerTrim;
  const th = MODEL.trimThickness;
  const hw = config.width / 2;
  const hl = config.length / 2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const end = sz > 0 ? 'front' : 'back';
      const side = sx > 0 ? 'right' : 'left';
      if (infillOf(config, end) !== 'clad' || infillOf(config, side) !== 'clad') continue;
      const recess = recesses.find((r) => {
        const [e, s] = cornerWalls(r.corner);
        return e === end && s === side;
      });
      // A recess turns one outer corner into two.
      const corners: [number, number][] = recess
        ? [
            [sx * hw, sz * (hl - recess.depth)],
            [sx * (hw - recess.width), sz * hl],
          ]
        : [[sx * hw, sz * hl]];
      for (const [x, z] of corners) {
        const top =
          (recess ? null : parapetTop(config, catalog.roof)) ??
          roofHeightAt(config, catalog.roof, x, z);
        // Two flanges of an L-profile, slightly proud of the cladding.
        g.add(
          box(
            [w, top, th],
            [x - (sx * w) / 2 + sx * th, top / 2, z + (sz * th) / 2],
            trim,
            'corner-trim',
          ),
          box(
            [th, top, w],
            [x + (sx * th) / 2, top / 2, z - (sz * w) / 2 + sz * th],
            trim,
            'corner-trim',
          ),
        );
      }
    }
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* Openings                                                            */
/* ------------------------------------------------------------------ */

/** Sheet panel of size w × h with its top-left corner at (x0, y0) in local coords. */
function panel(w: number, h: number, front: Material, back: Material, x0 = 0, y0 = 0): Group {
  const shape = new Shape();
  shape.moveTo(x0, y0);
  shape.lineTo(x0 + w, y0);
  shape.lineTo(x0 + w, y0 + h);
  shape.lineTo(x0, y0 + h);
  shape.closePath();
  const geo = new ShapeGeometry(shape);
  const g = new Group();
  const f = new Mesh(geo, front);
  f.position.z = 0.012;
  f.castShadow = true;
  f.receiveShadow = true;
  const b = new Mesh(flipped(geo), back);
  b.position.z = -0.012;
  g.add(f, b);
  return g;
}

/** Rectangular frame of square tubes around a w × h area starting at (x0, y0). */
function tubeFrame(w: number, h: number, mat: Material, x0 = 0, y0 = 0, s = 0.04, z = 0): Group {
  const g = new Group();
  g.add(
    box([w, s, s], [x0 + w / 2, y0 + s / 2, z], mat),
    box([w, s, s], [x0 + w / 2, y0 + h - s / 2, z], mat),
    box([s, h - 2 * s, s], [x0 + s / 2, y0 + h / 2, z], mat),
    box([s, h - 2 * s, s], [x0 + w - s / 2, y0 + h / 2, z], mat),
  );
  return g;
}

function handle(ctx: Ctx, x: number, y: number, vertical = false): Group {
  const g = new Group();
  const d = ctx.mats.dark();
  g.add(box(vertical ? [0.03, 0.16, 0.03] : [0.16, 0.03, 0.03], [x, y, 0.05], d, 'handle'));
  g.add(box([0.05, 0.1, 0.012], [x, y, 0.02], d, 'handle-plate'));
  return g;
}

function gateSheet(ctx: Ctx): Material {
  const cladding =
    ctx.catalog.claddings.find((c) => c.id === ctx.config.wallCladding) ??
    ctx.catalog.claddings.find((c) => c.surface === 'wall')!;
  return ctx.mats.claddingSheet(ctx.openingColor, cladding);
}

function buildOpening(ctx: Ctx, o: Opening): Group | null {
  const { config, mats } = ctx;
  const infill = infillOf(config, o.wall);
  if (infill === 'open' || infill === 'house') return null;
  if (infill === 'slats' && o.type !== 'door') return null;
  const model = ctx.catalog.openings.find((m) => m.id === o.model);
  const sill = model?.sill ?? 0;
  const g = new Group();
  g.name = `opening:${o.id}`;
  g.userData = { openingId: o.id, wall: o.wall, type: o.type };
  const f = wallFrame(config, o.wall, setbackAt(config, o.wall, o.x));
  g.position.set(...f.position);
  g.rotation.y = f.rotationY;

  const inner = new Group();
  inner.position.set(o.x, sill, 0);
  g.add(inner);
  const { width: w, height: h } = o;
  const trim = mats.trim(ctx.trimColor);
  const fw = MODEL.frameWidth;
  const fd = MODEL.frameDepth;
  const back = mats.interior(false);

  // Frame (flashing) around the opening. Jambs reach into the wall so the
  // reveal between leaf and frame reads as trim, not as a gap.
  const reveal = MODEL.leafInset + 0.02;
  const depth = fd + reveal;
  const zc = (fd - reveal) / 2;
  const jy = (h + fw) / 2 - (o.type === 'window' ? fw / 2 : 0);
  inner.add(
    box([fw, h + fw, depth], [-w / 2 - fw / 2 + 0.01, jy, zc], trim, 'frame'),
    box([fw, h + fw, depth], [w / 2 + fw / 2 - 0.01, jy, zc], trim, 'frame'),
    box([w + 2 * fw, fw, depth], [0, h + fw / 2 - 0.01, zc], trim, 'frame'),
  );
  if (o.type === 'window') {
    inner.add(box([w + 2 * fw + 0.04, fw, fd + 0.04], [0, -fw / 2, fd / 2 + 0.02], trim, 'sill'));
  }

  const z = -MODEL.leafInset;

  if (o.type === 'gate') {
    const kind = model?.gateKind ?? 'upAndOver';
    const sheet =
      kind === 'sectional'
        ? mats.sheet(ctx.openingColor, 'softline', 'horizontal')
        : gateSheet(ctx);
    if (kind === 'upAndOver') {
      const pivot = new Group();
      pivot.position.set(0, h, z);
      const leaf = new Group();
      leaf.add(panel(w - 0.01, h - 0.01, sheet, back, -w / 2 + 0.005, -h + 0.005));
      leaf.add(tubeFrame(w - 0.01, h - 0.01, trim, -w / 2 + 0.005, -h + 0.005, 0.04, -0.03));
      leaf.add(handle(ctx, 0, -h + 1.0));
      pivot.add(leaf);
      inner.add(pivot);
      ctx.animators.push((t) => {
        const e = ease(t);
        pivot.rotation.x = (-Math.PI / 2) * 0.97 * e;
        pivot.position.z = z - h * 0.55 * e;
        pivot.position.y = h + 0.02 * e;
      });
    } else if (kind === 'doubleWing') {
      const lw = w / 2 - 0.008;
      for (const side of [-1, 1]) {
        const pivot = new Group();
        pivot.position.set(side * (w / 2), 0, z);
        const leaf = new Group();
        const x0 = side < 0 ? 0.004 : -lw - 0.004;
        leaf.add(panel(lw, h - 0.01, sheet, back, x0, 0.005));
        leaf.add(tubeFrame(lw, h - 0.01, trim, x0, 0.005, 0.04, -0.03));
        if (side < 0) leaf.add(handle(ctx, lw - 0.08, 1.05, true));
        pivot.add(leaf);
        inner.add(pivot);
        ctx.animators.push((t) => {
          pivot.rotation.y = -side * 1.75 * ease(t);
        });
      }
    } else {
      // Sectional: vertical curtain that rolls into a horizontal track under the roof.
      const sections = Math.max(3, Math.round(h / 0.5));
      const vertical = new Group();
      vertical.position.set(0, h, z);
      const curtain = new Group();
      curtain.add(panel(w - 0.01, h - 0.01, sheet, back, -w / 2 + 0.005, -h + 0.005));
      for (let i = 1; i < sections; i++) {
        curtain.add(
          box(
            [w - 0.01, 0.012, 0.03],
            [0, -h + (h * i) / sections, 0.004],
            mats.dark(),
            'section-joint',
          ),
        );
      }
      vertical.add(curtain);
      const horizontal = new Group();
      horizontal.position.set(0, h + 0.04, z - 0.04);
      const ceiling = panel(w - 0.01, h - 0.01, sheet, back, -w / 2 + 0.005, -h + 0.005);
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.y = 0;
      horizontal.add(ceiling);
      horizontal.visible = false;
      inner.add(vertical, horizontal);
      ctx.animators.push((t) => {
        const e = ease(t);
        vertical.scale.y = Math.max(0.001, 1 - e);
        vertical.visible = e < 0.999;
        horizontal.visible = e > 0.001;
        horizontal.scale.set(1, 1, Math.max(0.001, e));
        // Rails along the walls of the opening (visible when opened).
      });
      for (const side of [-1, 1]) {
        inner.add(
          box([0.04, 0.04, h], [side * (w / 2 - 0.02), h + 0.06, z - h / 2], mats.steel(), 'track'),
        );
      }
    }
  } else if (o.type === 'door') {
    const pivot = new Group();
    pivot.position.set(-w / 2, 0, z);
    const leaf = new Group();
    if (infill === 'slats') {
      // Slatted door matching the wall.
      const lw = w - 0.01;
      const lh = h - 0.01;
      const boards = slatBoards(
        [
          [0.005, lh],
          [0.005 + lw, lh],
        ],
        [],
        mats.boards(ctx.slatColor),
        0,
      ).filter((m) => m.position.y < lh - 0.02);
      leaf.add(...boards);
    } else {
      leaf.add(panel(w - 0.01, h - 0.01, gateSheet(ctx), back, 0.005, 0.005));
    }
    leaf.add(tubeFrame(w - 0.01, h - 0.01, trim, 0.005, 0.005, 0.035, -0.03));
    leaf.add(handle(ctx, w - 0.1, 1.0));
    pivot.add(leaf);
    inner.add(pivot);
    ctx.animators.push((t) => {
      pivot.rotation.y = -1.45 * ease(t);
    });
  } else {
    // Window: frame, glass, and a horizontal transom.
    const frame = tubeFrame(w, h, mats.trim(ctx.trimColor), -w / 2, 0, 0.045, z + 0.01);
    inner.add(frame);
    const glass = panel(w - 0.09, h - 0.09, mats.glass(), mats.glass(), -w / 2 + 0.045, 0.045);
    glass.position.z = z + 0.01;
    for (const c of glass.children) (c as Mesh).castShadow = false;
    inner.add(glass);
  }

  return g;
}

function ease(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/* ------------------------------------------------------------------ */
/* Steel frame (inside)                                               */
/* ------------------------------------------------------------------ */

function buildFrame(ctx: Ctx): Object3D {
  const { config, catalog } = ctx;
  const reinforced = ctx.addons.has('reinforced');
  const profile =
    catalog.frameProfiles.find((x) => x.id === config.frameProfile) ?? catalog.frameProfiles[0];
  const p = profile ? Math.max(profile.width, profile.height) / 1000 : reinforced ? 0.04 : 0.03;
  const spacing = reinforced ? 0.8 : 1.1;
  const inset = MODEL.wallInset + p / 2 + 0.002;
  const matrices: Matrix4[] = [];
  const roof = catalog.roof;

  for (const wall of WALLS) {
    if (infillOf(config, wall) !== 'clad') continue;
    for (const { s0: from, s1: to, setback } of wallSegments(config, wall)) {
      const len = to - from;
      const f = wallFrame(config, wall, setback);
      const rot = new Matrix4().makeRotationY(f.rotationY);
      const toWorld = (s: number, y: number): Vector3 =>
        new Vector3(s, y, -inset).applyMatrix4(rot).add(new Vector3(...f.position));
      const openings = config.openings
        .filter((o) => o.wall === wall && o.x > from && o.x < to)
        .map((o) => ({
          a: o.x - o.width / 2 - p,
          b: o.x + o.width / 2 + p,
          sill: sillOf(ctx, o),
          o,
        }));
      const count = Math.max(1, Math.round(len / spacing));
      const posts: number[] = [];
      for (let i = 0; i <= count; i++) posts.push(from + p / 2 + ((len - p) * i) / count);
      for (const o of openings) posts.push(o.a + p / 2, o.b - p / 2);
      for (const s of posts) {
        const blocked = openings.find((o) => s > o.a + p && s < o.b - p);
        const top = wallTopAt(config, roof, wall, s, setback) - 0.03;
        if (!blocked) {
          matrices.push(beamMatrix(toWorld(s, 0), toWorld(s, top), p));
        } else if (blocked.sill > 0.1) {
          matrices.push(beamMatrix(toWorld(s, 0), toWorld(s, blocked.sill), p));
          const head = blocked.sill + blocked.o.height;
          if (top - head > 0.1) matrices.push(beamMatrix(toWorld(s, head), toWorld(s, top), p));
        } else {
          const head = blocked.o.height;
          if (top - head > 0.1) matrices.push(beamMatrix(toWorld(s, head + p), toWorld(s, top), p));
        }
      }
      // Bottom rail (interrupted by gates and doors), top rail following the roof line.
      const cuts = openings.filter((o) => o.sill < 0.1).sort((x, y) => x.a - y.a);
      let start = from;
      for (const c of cuts) {
        if (c.a - start > 0.1)
          matrices.push(beamMatrix(toWorld(start, p / 2), toWorld(c.a, p / 2), p));
        start = c.b;
      }
      if (to - start > 0.1) matrices.push(beamMatrix(toWorld(start, p / 2), toWorld(to, p / 2), p));
      const apex =
        config.roof.type === 'gable' && (wall === 'front' || wall === 'back') && from < 0 && to > 0;
      const tops = apex ? [from, 0, to] : [from, to];
      for (let i = 0; i < tops.length - 1; i++) {
        const s0 = tops[i]!;
        const s1 = tops[i + 1]!;
        matrices.push(
          beamMatrix(
            toWorld(s0, wallTopAt(config, roof, wall, s0, setback) - p / 2 - 0.02),
            toWorld(s1, wallTopAt(config, roof, wall, s1, setback) - p / 2 - 0.02),
            p,
          ),
        );
      }
      // Lintels over openings.
      for (const o of openings) {
        const y = o.sill + o.o.height + p / 2;
        matrices.push(beamMatrix(toWorld(o.a, y), toWorld(o.b, y), p));
        if (o.sill > 0.1)
          matrices.push(beamMatrix(toWorld(o.a, o.sill - p / 2), toWorld(o.b, o.sill - p / 2), p));
      }
    }
  }

  // Rafters and purlins under each roof slope.
  for (const s of slopes(config, catalog)) {
    // Keep rafters and purlins inside the wall planes (they must not show through
    // the cladding, e.g. below a parapet).
    const pa0 = s.paInner[0] + inset - p / 2;
    const pa1 = s.paInner[1] - inset + p / 2;
    const pd0 = s.pdInner[0] + (config.roof.type === 'gable' ? 0 : inset);
    const pd1 = s.pdInner[1] - inset;
    const across = pa1 - pa0;
    const n = Math.max(1, Math.round(across / spacing));
    const lift = -p / 2 - 0.004;
    for (let i = 0; i <= n; i++) {
      const pa = pa0 + p / 2 + ((across - p) * i) / n;
      matrices.push(
        beamMatrix(
          new Vector3(...slopePoint(s, pd0, pa, lift)),
          new Vector3(...slopePoint(s, pd1, pa, lift)),
          p,
        ),
      );
    }
    const purlins = 3;
    for (let j = 0; j <= purlins; j++) {
      const pd = pd0 + ((pd1 - pd0) * j) / purlins;
      matrices.push(
        beamMatrix(
          new Vector3(...slopePoint(s, pd, pa0, lift - p)),
          new Vector3(...slopePoint(s, pd, pa1, lift - p)),
          p,
        ),
      );
    }
  }

  const mesh = new InstancedMesh(sharedUnitBox(), ctx.mats.steel(), matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.name = 'steel-frame';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

function buildExtras(ctx: Ctx): Object3D[] {
  const out: Object3D[] = [];
  const { config } = ctx;
  if (ctx.addons.has('anchoring')) {
    const steel = ctx.mats.steel();
    const hw = config.width / 2;
    const hl = config.length / 2;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const x = sx * (hw + 0.025);
        const z = sz * (hl + 0.025);
        out.push(box([0.05, 0.12, 0.05], [x, 0.06, z], steel, 'anchor'));
        out.push(box([0.12, 0.01, 0.12], [x, 0.005, z], steel, 'anchor-plate'));
      }
    }
  }
  if (ctx.addons.has('floor')) out.push(buildFloor(ctx));
  if (ctx.addons.has('gateMotor')) {
    const gate = config.openings.find((o) => {
      const k = ctx.catalog.openings.find((m) => m.id === o.model)?.gateKind;
      return o.type === 'gate' && (k === 'upAndOver' || k === 'sectional');
    });
    if (gate) {
      const f = wallFrame(config, gate.wall, setbackAt(config, gate.wall, gate.x));
      const grp = new Group();
      grp.position.set(...f.position);
      grp.rotation.y = f.rotationY;
      const depth = Math.min(
        2.8,
        wallLength(config, gate.wall === 'front' || gate.wall === 'back' ? 'left' : 'front') - 0.6,
      );
      const y = gate.height + 0.12;
      grp.add(
        box([0.06, 0.04, depth], [gate.x, y, -depth / 2 - 0.05], ctx.mats.steel(), 'motor-rail'),
      );
      grp.add(box([0.26, 0.12, 0.34], [gate.x, y - 0.04, -depth - 0.15], ctx.mats.dark(), 'motor'));
      out.push(grp);
    }
  }
  return out;
}

const DECK_WOOD: CatalogColor = {
  id: 'deck-wood',
  name: { pl: 'Drewno' },
  code: null,
  hex: '#A87A4D',
  grainHex: '#7E5733',
  finish: 'wood',
};

/** Wooden floor deck on sleepers and concrete blocks (kennels, sheds). */
function buildFloor(ctx: Ctx): Group {
  const { config } = ctx;
  const g = new Group();
  g.name = 'floor';
  const wood = ctx.mats.boards(ctx.catalog.colors.find((c) => c.finish === 'wood') ?? DECK_WOOD);
  const hw = config.width / 2 - 0.03;
  const hl = config.length / 2 - 0.03;
  const top = 0.12;
  const th = 0.028;
  const plank = 0.14;
  const gap = 0.012;
  const n = Math.max(1, Math.floor((2 * hw + gap) / (plank + gap)));
  const pw = (2 * hw - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    const x = -hw + pw / 2 + i * (pw + gap);
    const m = beam([x, top - th / 2, -hl], [x, top - th / 2, hl], th, wood, pw);
    m.name = 'deck-plank';
    g.add(m);
  }
  // Edge boards just outside the walls: the deck reads as a wooden plinth.
  const ex = config.width / 2 + 0.035;
  const ez = config.length / 2 + 0.035;
  const rim: [V3, V3][] = [
    [
      [-ex - 0.015, top / 2, ez],
      [ex + 0.015, top / 2, ez],
    ],
    [
      [-ex - 0.015, top / 2, -ez],
      [ex + 0.015, top / 2, -ez],
    ],
    [
      [-ex, top / 2, -ez],
      [-ex, top / 2, ez],
    ],
    [
      [ex, top / 2, -ez],
      [ex, top / 2, ez],
    ],
  ];
  for (const [a, b] of rim) {
    const m = beam(a, b, top, wood, 0.03);
    m.name = 'deck-rim';
    g.add(m);
  }
  const sleepers = Math.max(2, Math.ceil((2 * hl) / 1.2) + 1);
  for (let j = 0; j < sleepers; j++) {
    const z = -hl + 0.05 + ((2 * hl - 0.1) * j) / (sleepers - 1);
    g.add(
      beam(
        [-hw, top - th - 0.035, z],
        [hw, top - th - 0.035, z],
        0.07,
        ctx.mats.boards(DECK_WOOD),
        0.07,
      ),
    );
    for (const x of [-hw + 0.1, hw - 0.1]) {
      g.add(
        box(
          [0.18, top - th - 0.07, 0.18],
          [x, (top - th - 0.07) / 2, z],
          ctx.mats.concrete(),
          'deck-block',
        ),
      );
    }
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export function buildGarage(
  config: GarageConfig,
  catalog: Catalog,
  options: BuildOptions = {},
): GarageModel {
  const mats = options.materials ?? new MaterialLibrary();
  const ctx: Ctx = {
    config,
    catalog,
    mats,
    wallColor: findColor(catalog, config.wallColor),
    openingColor: findColor(catalog, config.openingColor ?? config.wallColor),
    slatColor: findColor(catalog, config.slatColor ?? config.wallColor),
    roofColor: findColor(catalog, config.roofColor),
    trimColor: findColor(catalog, config.trimColor),
    addons: addonKinds(config, catalog),
    animators: [],
  };

  const root = new Group();
  root.name = 'garage';
  const walls = new Group();
  walls.name = 'walls';
  for (const w of WALLS) {
    const wall = buildWall(ctx, w);
    if (wall) walls.add(wall);
  }
  root.add(walls);
  root.add(buildRoof(ctx));
  root.add(buildCornerTrims(ctx));
  root.add(buildStructure(ctx));
  for (const annex of annexesOf(config)) root.add(buildAnnex(ctx, annex));
  if (options.context !== false) {
    const house = buildHouse(ctx);
    if (house) root.add(house);
  }

  const openingGroups = new Map<string, Group>();
  const openings = new Group();
  openings.name = 'openings';
  for (const o of config.openings) {
    const g = buildOpening(ctx, o);
    if (!g) continue;
    openingGroups.set(o.id, g);
    openings.add(g);
  }
  root.add(openings);
  if (options.frame !== false) root.add(buildFrame(ctx));
  for (const e of buildExtras(ctx)) root.add(e);

  const setOpen = (t: number) => {
    for (const a of ctx.animators) a(t);
  };
  setOpen(options.open ?? 0);

  return {
    root,
    openings: openingGroups,
    setOpen,
    dispose() {
      const shared = sharedUnitBox();
      const seen = new Set<BufferGeometry>();
      root.traverse((obj) => {
        const g = (obj as Mesh).geometry as BufferGeometry | undefined;
        if (g && g !== shared && !seen.has(g)) {
          seen.add(g);
          g.dispose();
        }
      });
    },
  };
}
