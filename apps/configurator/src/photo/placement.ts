/**
 * Garage placement on a photo.
 *
 * The camera comes from the photo, not from the user: focal length from EXIF
 * (or a typical phone lens), eye height 1.6 m, tilt and roll from the horizon
 * line. The garage is then a rigid object standing on the ground, so it can only
 * be moved, turned and resized – it can never be bent into a wrong perspective.
 *
 * World axes are three.js axes (y up, metres); the camera stands at
 * (0, EYE_HEIGHT, 0) and looks towards -z. Pixels have a top-left origin.
 */

export type Pt = [number, number];
export type V3 = [number, number, number];

export const EYE_HEIGHT = 1.6;
export const MAX_DISTANCE = 60;
export const SIZE_MIN = 0.5;
export const SIZE_MAX = 2;
export const HORIZON_MIN = 0.1;
export const HORIZON_MAX = 0.8;
/** People tilt the phone down a little, so the horizon sits just above the middle. */
const DEFAULT_HORIZON = 0.47;
/** 35 mm equivalent of a typical phone main camera. */
const DEFAULT_FOCAL_35 = 26;
const NEAR = 0.3;

export interface PhotoFrame {
  width: number;
  height: number;
  /** Focal length in pixels. */
  focal: number;
}

export interface Placement {
  /** Ground position of the garage origin. */
  x: number;
  z: number;
  /** Degrees, counter-clockwise seen from above; 0 = front towards the viewer. */
  rotation: number;
  /** 1 = real size for a photo taken at eye height. */
  size: number;
  /** Horizon height at the left and right edge of the photo (0..1 from the top). */
  horizon: [number, number];
}

/** Garage outline on the ground, in its own coordinates. */
export interface Footprint {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Camera {
  /** World-to-camera rotation rows (camera x right, y down, z forward). */
  R: [V3, V3, V3];
  t: V3;
  focal: number;
  width: number;
  height: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function photoFrame(width: number, height: number, focal35?: number | null): PhotoFrame {
  // "35 mm equivalent" compares image diagonals (36 × 24 mm film).
  const focal = ((focal35 || DEFAULT_FOCAL_35) / Math.hypot(36, 24)) * Math.hypot(width, height);
  return { width, height, focal };
}

export function cameraFor(frame: PhotoFrame, horizon: [number, number]): Camera {
  const { width: w, height: h, focal } = frame;
  const y1 = horizon[0] * h;
  const y2 = horizon[1] * h;
  const roll = Math.atan2(y2 - y1, w);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  // Signed distance from the image centre to the horizon (positive = below it).
  const d = (w / 2) * sr + (y1 - h / 2) * cr;
  const pitch = Math.atan2(d, focal);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const right: V3 = [1, 0, 0];
  const down: V3 = [0, -cp, -sp];
  const forward: V3 = [0, sp, -cp];
  const mix = (a: number, b: number): V3 => [
    a * right[0] + b * down[0],
    a * right[1] + b * down[1],
    a * right[2] + b * down[2],
  ];
  const R: [V3, V3, V3] = [mix(cr, -sr), mix(sr, cr), forward];
  const eye: V3 = [0, EYE_HEIGHT, 0];
  return { R, t: [-dot(R[0], eye), -dot(R[1], eye), -dot(R[2], eye)], focal, width: w, height: h };
}

function toCamera(cam: Camera, p: V3): V3 {
  return [dot(cam.R[0], p) + cam.t[0], dot(cam.R[1], p) + cam.t[1], dot(cam.R[2], p) + cam.t[2]];
}

const toPixel = (cam: Camera, c: V3): Pt => [
  (cam.focal * c[0]) / c[2] + cam.width / 2,
  (cam.focal * c[1]) / c[2] + cam.height / 2,
];

/** World point to pixels; null behind the camera. */
export function project(cam: Camera, p: V3): Pt | null {
  const c = toCamera(cam, p);
  return c[2] > NEAR ? toPixel(cam, c) : null;
}

/** World segment to pixels, cut at the camera plane. */
export function projectSegment(cam: Camera, a: V3, b: V3): [Pt, Pt] | null {
  const p = toCamera(cam, a);
  const q = toCamera(cam, b);
  if (p[2] <= NEAR && q[2] <= NEAR) return null;
  const cut = (from: V3, to: V3): V3 => {
    const k = (NEAR - from[2]) / (to[2] - from[2]);
    return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, NEAR];
  };
  return [toPixel(cam, p[2] <= NEAR ? cut(p, q) : p), toPixel(cam, q[2] <= NEAR ? cut(q, p) : q)];
}

/**
 * Ground point (x, z) seen at a pixel. Pixels at or above the horizon give the
 * farthest allowed point in that direction, so dragging never jumps.
 */
export function groundAt(cam: Camera, [u, v]: Pt): Pt {
  const c: V3 = [(u - cam.width / 2) / cam.focal, (v - cam.height / 2) / cam.focal, 1];
  const [r0, r1, r2] = cam.R;
  const dir = [0, 1, 2].map((i) => r0[i]! * c[0] + r1[i]! * c[1] + r2[i]! * c[2]) as V3;
  const flat = Math.hypot(dir[0], dir[2]);
  const dist = dir[1] < 0 ? (EYE_HEIGHT / -dir[1]) * flat : Infinity;
  const k = Math.min(dist, MAX_DISTANCE) / flat;
  return [dir[0] * k, dir[2] * k];
}

/** Garage-local point to world, for the given placement. */
export function placePoint(p: Placement, [x, y, z]: V3): V3 {
  const a = (p.rotation * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p.x + p.size * (x * c + z * s), p.size * y, p.z + p.size * (-x * s + z * c)];
}

export function footprintCorners(f: Footprint, y = 0): V3[] {
  return [
    [f.minX, y, f.maxZ],
    [f.maxX, y, f.maxZ],
    [f.maxX, y, f.minZ],
    [f.minX, y, f.minZ],
  ];
}

export const normalizeAngle = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** Keep values in range and the whole garage in front of the camera. */
export function clampPlacement(p: Placement, f: Footprint): Placement {
  const size = clamp(p.size, SIZE_MIN, SIZE_MAX);
  const reach =
    size * Math.max(...footprintCorners(f).map(([x, , z]) => Math.hypot(x, z))) + NEAR * 2;
  const z = Math.min(p.z, -reach);
  const k = Math.min(1, MAX_DISTANCE / Math.hypot(p.x, z));
  return {
    ...p,
    size,
    rotation: normalizeAngle(p.rotation),
    x: p.x * k,
    z: Math.min(z * k, -reach),
  };
}

/** Move the garage so that its origin stands at the given pixel. */
export function moveTo(frame: PhotoFrame, p: Placement, f: Footprint, px: Pt): Placement {
  const [x, z] = groundAt(cameraFor(frame, p.horizon), px);
  return clampPlacement({ ...p, x, z }, f);
}

/** Pixel of the garage origin on the ground. */
export function originPixel(frame: PhotoFrame, p: Placement): Pt {
  return project(cameraFor(frame, p.horizon), [p.x, 0, p.z]) ?? [frame.width / 2, frame.height];
}

/** Change the horizon while the garage keeps standing on the same spot of the photo. */
export function setHorizon(
  frame: PhotoFrame,
  p: Placement,
  f: Footprint,
  horizon: [number, number],
): Placement {
  const px = originPixel(frame, p);
  const next = horizon.map((v) => clamp(v, HORIZON_MIN, HORIZON_MAX)) as [number, number];
  return moveTo(frame, { ...p, horizon: next }, f, px);
}

/** Real-size garage in a three-quarter view, as close as fits in the photo. */
export function defaultPlacement(frame: PhotoFrame, f: Footprint, height: number): Placement {
  const horizon: [number, number] = [DEFAULT_HORIZON, DEFAULT_HORIZON];
  const cam = cameraFor(frame, horizon);
  const outline = [...footprintCorners(f), ...footprintCorners(f, height)];
  let p = clampPlacement({ x: 0, z: 0, rotation: -28, size: 1, horizon }, f);
  while (p.z > -MAX_DISTANCE) {
    const fits = outline.every((q) => {
      const px = project(cam, placePoint(p, q));
      return (
        px &&
        px[0] > 0.1 * frame.width &&
        px[0] < 0.9 * frame.width &&
        px[1] > 0.04 * frame.height &&
        px[1] < 0.9 * frame.height
      );
    });
    if (fits) break;
    p = { ...p, z: p.z - 0.25 };
  }
  return clampPlacement(p, f);
}

/** FocalLengthIn35mmFilm from the EXIF block of a JPEG; null when absent. */
export function focal35FromExif(buffer: ArrayBuffer): number | null {
  const d = new DataView(buffer);
  try {
    if (d.getUint16(0) !== 0xffd8) return null;
    let at = 2;
    while (d.getUint8(at) === 0xff && d.getUint8(at + 1) !== 0xda) {
      const isExif = d.getUint8(at + 1) === 0xe1 && d.getUint32(at + 4) === 0x45786966;
      if (!isExif) {
        at += 2 + d.getUint16(at + 2);
        continue;
      }
      const tiff = at + 10;
      const le = d.getUint16(tiff) === 0x4949;
      const find = (ifd: number, tag: number): number | null => {
        const n = d.getUint16(ifd, le);
        for (let i = 0; i < n; i++) {
          const e = ifd + 2 + i * 12;
          if (d.getUint16(e, le) === tag) return e + 8;
        }
        return null;
      };
      const pointer = find(tiff + d.getUint32(tiff + 4, le), 0x8769);
      if (pointer === null) return null;
      const value = find(tiff + d.getUint32(pointer, le), 0xa405);
      const focal = value === null ? 0 : d.getUint16(value, le);
      return focal >= 8 && focal <= 300 ? focal : null;
    }
  } catch {
    // Truncated or damaged metadata: fall back to the typical lens.
  }
  return null;
}
