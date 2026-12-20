/**
 * Camera pose from four marked ground corners (planar homography).
 *
 * The user drags 4 handles onto the corners of the garage footprint in a photo.
 * Those image points and the real footprint (metres) give a homography H from
 * the ground plane to the image. With a pinhole camera (principal point at the
 * image centre, focal length estimated from H or a typical phone default) H
 * decomposes into rotation and translation, i.e. a three.js camera that sees
 * the ground plane exactly like the photo does.
 */

export type Pt = [number, number];
export type Mat3 = [number, number, number, number, number, number, number, number, number];

/** Solve A x = b (n×n) with Gaussian elimination and partial pivoting. */
export function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    if (Math.abs(M[p]![c]!) < 1e-12) return null;
    [M[c], M[p]] = [M[p]!, M[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / M[c]![c]!;
      for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  return M.map((row, i) => row[n]! / row[i]!);
}

/** Homography mapping src[i] → dst[i] (row-major, h33 = 1). */
export function homography(src: Pt[], dst: Pt[]): Mat3 | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i]!;
    const [u, v] = dst[i]!;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solve(A, b);
  if (!h) return null;
  return [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!, 1];
}

export function applyH(H: Mat3, p: Pt): Pt {
  const w = H[6] * p[0] + H[7] * p[1] + H[8];
  return [(H[0] * p[0] + H[1] * p[1] + H[2]) / w, (H[3] * p[0] + H[4] * p[1] + H[5]) / w];
}

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: V3) => Math.hypot(a[0], a[1], a[2]);

/**
 * Focal length (pixels) implied by a plane homography whose image coordinates
 * are centred on the principal point. Null when the estimate is unstable.
 */
export function focalFromHomography(H: Mat3): number | null {
  const [h11, h12, , h21, h22, , h31, h32] = H;
  const candidates: number[] = [];
  const d1 = h31 * h32;
  if (Math.abs(d1) > 1e-12) candidates.push(-(h11 * h12 + h21 * h22) / d1);
  const d2 = h32 * h32 - h31 * h31;
  if (Math.abs(d2) > 1e-12) candidates.push((h11 * h11 + h21 * h21 - h12 * h12 - h22 * h22) / d2);
  const ok = candidates.filter((f2) => f2 > 0).map(Math.sqrt);
  return ok.length ? ok[0]! : null;
}

export interface Pose {
  /** Focal length in pixels. */
  focal: number;
  /** Camera-from-world rotation (rows) in OpenCV convention, world = three.js axes. */
  R: [V3, V3, V3];
  t: V3;
  /** Camera position in world (three.js axes). */
  position: V3;
  /** Reprojection error of the 4 corners, in pixels (RMS). */
  error: number;
}

/**
 * Pose of a camera that sees the ground rectangle `ground` (world x,z in metres)
 * at image points `image` (pixels), image size w×h.
 */
export function poseFromCorners(
  image: Pt[],
  ground: Pt[],
  w: number,
  h: number,
  defaultFocal = 0.75 * Math.max(w, h),
): Pose | null {
  const cx = w / 2;
  const cy = h / 2;
  const centred = image.map(([u, v]) => [u - cx, v - cy] as Pt);
  const H = homography(ground, centred);
  if (!H) return null;

  const est = focalFromHomography(H);
  const longSide = Math.max(w, h);
  const focal = est && est > 0.4 * longSide && est < 2.5 * longSide ? est : defaultFocal;

  // B = K^-1 H, columns b1 (x axis), b2 (z axis of the plane), b3 (translation).
  const col = (j: number): V3 => [H[j]! / focal, H[3 + j]! / focal, H[6 + j]!];
  const b1 = col(0);
  const b2 = col(1);
  const b3 = col(2);
  let lambda = 2 / (norm(b1) + norm(b2));
  if (b3[2] * lambda < 0) lambda = -lambda; // ground must be in front of the camera
  const r1 = scale(b1, lambda);
  const r2raw = scale(b2, lambda);
  const t = scale(b3, lambda);
  // Gram–Schmidt: closest proper rotation.
  const e1 = scale(r1, 1 / norm(r1));
  const r2o = sub(r2raw, scale(e1, dot(r2raw, e1)));
  const e2 = scale(r2o, 1 / norm(r2o));
  const e3 = cross(e1, e2);

  // Plane coords (a, b, c) = (x, z, -y) in three.js world axes.
  // Columns of the world→camera rotation for world x, y, z axes:
  const colX = e1;
  const colY = scale(e3, -1);
  const colZ = e2;
  const R: [V3, V3, V3] = [
    [colX[0], colY[0], colZ[0]],
    [colX[1], colY[1], colZ[1]],
    [colX[2], colY[2], colZ[2]],
  ];
  // Camera centre C = -R^T t.
  const position: V3 = [
    -(R[0][0] * t[0] + R[1][0] * t[1] + R[2][0] * t[2]),
    -(R[0][1] * t[0] + R[1][1] * t[1] + R[2][1] * t[2]),
    -(R[0][2] * t[0] + R[1][2] * t[1] + R[2][2] * t[2]),
  ];

  let err = 0;
  for (let i = 0; i < 4; i++) {
    const p = project({ R, t, focal }, [ground[i]![0], 0, ground[i]![1]], w, h);
    err += (p[0] - image[i]![0]) ** 2 + (p[1] - image[i]![1]) ** 2;
  }
  return { focal, R, t, position, error: Math.sqrt(err / 4) };
}

/** Project a world point to pixel coordinates (top-left origin). */
export function project(pose: Pick<Pose, 'R' | 't' | 'focal'>, p: V3, w: number, h: number): Pt {
  const { R, t, focal } = pose;
  const x = dot(R[0], p) + t[0];
  const y = dot(R[1], p) + t[1];
  const z = dot(R[2], p) + t[2];
  return [(focal * x) / z + w / 2, (focal * y) / z + h / 2];
}

/**
 * Pose for the marked corners, trying the mirrored footprint when the first
 * solution puts the camera below the ground (corners marked in mirror order).
 */
export function solveScene(
  image: Pt[],
  width: number,
  length: number,
  w: number,
  h: number,
): (Pose & { mirrored: boolean }) | null {
  const hw = width / 2;
  const hl = length / 2;
  // Corner order: front-left, front-right, back-right, back-left.
  const ground: Pt[] = [
    [-hw, hl],
    [hw, hl],
    [hw, -hl],
    [-hw, -hl],
  ];
  const a = poseFromCorners(image, ground, w, h);
  if (a && a.position[1] > 0) return { ...a, mirrored: false };
  const mirrored = ground.map(([x, z]) => [x, -z] as Pt);
  const b = poseFromCorners(image, mirrored, w, h);
  if (b && b.position[1] > 0) return { ...b, mirrored: true };
  return null;
}

/** OpenCV-style look-at camera (x right, y down, z forward). */
export function lookAt(eye: V3, target: V3): { R: [V3, V3, V3]; t: V3 } {
  const f = sub(target, eye);
  const z = scale(f, 1 / norm(f));
  const xr = cross(z, [0, 1, 0]);
  const x = scale(xr, 1 / norm(xr));
  const y = cross(z, x);
  const R: [V3, V3, V3] = [x, y, z];
  return { R, t: [-dot(x, eye), -dot(y, eye), -dot(z, eye)] };
}

/**
 * Starting corner positions (0..1 of the image) as a typical phone photo would
 * see the footprint: eye height 1.6 m, front-right three-quarter view.
 */
export function defaultCorners(width: number, length: number, w: number, h: number): Pt[] {
  const focal = 0.75 * Math.max(w, h);
  const ground: V3[] = [
    [-width / 2, 0, length / 2],
    [width / 2, 0, length / 2],
    [width / 2, 0, -length / 2],
    [-width / 2, 0, -length / 2],
  ];
  let dist = 3 + Math.max(width, length) * 0.9;
  for (let i = 0; i < 20; i++) {
    const eye: V3 = [dist * 0.45, 1.6, length / 2 + dist * 0.9];
    const cam = { ...lookAt(eye, [0, 1.1, 0]), focal };
    const pts = ground.map((p) => project(cam, p, w, h));
    const n = pts.map(([u, v]) => [u / w, v / h] as Pt);
    // Leave room above the footprint for the walls and roof.
    if (n.every(([u, v]) => u > 0.08 && u < 0.92 && v > 0.35 && v < 0.94)) return n;
    dist *= 1.15;
  }
  return [
    [0.3, 0.86],
    [0.66, 0.84],
    [0.62, 0.7],
    [0.36, 0.72],
  ];
}
