import { describe, expect, it } from 'vitest';
import {
  cameraFor,
  clampPlacement,
  defaultPlacement,
  EYE_HEIGHT,
  focal35FromExif,
  footprintCorners,
  groundAt,
  MAX_DISTANCE,
  moveTo,
  originPixel,
  photoFrame,
  placePoint,
  project,
  projectSegment,
  setHorizon,
  type Footprint,
  type Placement,
} from './placement';

const garage: Footprint = { minX: -1.75, maxX: 1.75, minZ: -2.75, maxZ: 2.75 };
const portrait = photoFrame(1200, 1600);
const landscape = photoFrame(1600, 1200);
const base: Placement = { x: 1, z: -10, rotation: 20, size: 1, horizon: [0.45, 0.45] };

describe('camera from the horizon', () => {
  for (const horizon of [
    [0.5, 0.5],
    [0.35, 0.35],
    [0.6, 0.6],
    [0.42, 0.5],
  ] as [number, number][]) {
    it(`far ground points and eye-height points lie on the line ${horizon.join('/')}`, () => {
      const cam = cameraFor(portrait, horizon);
      for (const x of [-3, 0, 4]) {
        const [u, v] = project(cam, [x, EYE_HEIGHT, -12])!;
        const line = (horizon[0] + (horizon[1] - horizon[0]) * (u / 1200)) * 1600;
        expect(v).toBeCloseTo(line, 4);
      }
    });
  }

  it('shows a 2 m tall object at 10 m with its true pixel height', () => {
    const cam = cameraFor(portrait, [0.5, 0.5]);
    const foot = project(cam, [0, 0, -10])!;
    const head = project(cam, [0, 2, -10])!;
    expect(foot[1] - head[1]).toBeCloseTo((portrait.focal * 2) / 10, 6);
  });

  it('groundAt inverts project', () => {
    const cam = cameraFor(landscape, [0.4, 0.46]);
    const [x, z] = groundAt(cam, project(cam, [2.5, 0, -14])!);
    expect(x).toBeCloseTo(2.5, 6);
    expect(z).toBeCloseTo(-14, 6);
  });

  it('limits the distance above the horizon', () => {
    const [x, z] = groundAt(cameraFor(portrait, [0.5, 0.5]), [600, 100]);
    expect(Math.hypot(x, z)).toBeCloseTo(MAX_DISTANCE, 6);
    expect(z).toBeLessThan(0);
  });

  it('cuts lines that pass behind the camera', () => {
    const cam = cameraFor(portrait, [0.5, 0.5]);
    expect(projectSegment(cam, [0, 0, 5], [0, 0, 9])).toBeNull();
    const seg = projectSegment(cam, [1, 0, 5], [1, 0, -9])!;
    expect(seg.flat().every(Number.isFinite)).toBe(true);
  });
});

describe('placement', () => {
  it('moves the garage to the pixel under the finger', () => {
    const p = moveTo(portrait, base, garage, [500, 1000]);
    const [u, v] = originPixel(portrait, p);
    expect(u).toBeCloseTo(500, 4);
    expect(v).toBeCloseTo(1000, 4);
    expect(p.rotation).toBe(20);
    expect(p.size).toBe(1);
  });

  it('keeps the spot on the photo when the horizon changes', () => {
    const before = originPixel(portrait, base);
    const after = originPixel(portrait, setHorizon(portrait, base, garage, [0.4, 0.43]));
    expect(after[0]).toBeCloseTo(before[0], 4);
    expect(after[1]).toBeCloseTo(before[1], 4);
  });

  it('turns the front to the right for a positive angle', () => {
    const [x] = placePoint({ ...base, x: 0, rotation: 90 }, [0, 0, 1]);
    expect(x).toBeCloseTo(1, 6);
  });

  it('never lets the garage reach the camera, at any size and angle', () => {
    for (const size of [0.1, 1, 9])
      for (const rotation of [0, 45, 270]) {
        const p = clampPlacement({ ...base, x: 0, z: 3, size, rotation }, garage);
        for (const q of footprintCorners(garage)) expect(placePoint(p, q)[2]).toBeLessThan(-0.3);
        expect(p.rotation).toBeGreaterThanOrEqual(-180);
        expect(p.rotation).toBeLessThan(180);
      }
  });

  it('starts with a real-size garage that fits in the photo', () => {
    const big: Footprint = { minX: -6, maxX: 6, minZ: -7.5, maxZ: 7.5 };
    for (const frame of [portrait, landscape])
      for (const f of [garage, big]) {
        const p = defaultPlacement(frame, f, 2.6);
        const cam = cameraFor(frame, p.horizon);
        expect(p.size).toBe(1);
        for (const q of [...footprintCorners(f), ...footprintCorners(f, 2.6)]) {
          const [u, v] = project(cam, placePoint(p, q))!;
          expect(u).toBeGreaterThan(0);
          expect(u).toBeLessThan(frame.width);
          expect(v).toBeGreaterThan(0);
          expect(v).toBeLessThan(frame.height);
        }
      }
  });
});

describe('focal length from EXIF', () => {
  /** Minimal JPEG header: APP0, then APP1 with IFD0 → Exif IFD → 0xA405. */
  const jpeg = (le: boolean, focal: number) => {
    const d = new DataView(new ArrayBuffer(80));
    d.setUint16(0, 0xffd8);
    d.setUint16(2, 0xffe0);
    d.setUint16(4, 4);
    d.setUint16(8, 0xffe1);
    d.setUint16(10, 60);
    d.setUint32(12, 0x45786966);
    const t = 18;
    d.setUint16(t, le ? 0x4949 : 0x4d4d);
    d.setUint16(t + 2, 42, le);
    d.setUint32(t + 4, 8, le);
    d.setUint16(t + 8, 1, le);
    d.setUint16(t + 10, 0x8769, le);
    d.setUint16(t + 12, 4, le);
    d.setUint32(t + 14, 1, le);
    d.setUint32(t + 18, 26, le);
    d.setUint16(t + 26, 1, le);
    d.setUint16(t + 28, 0xa405, le);
    d.setUint16(t + 30, 3, le);
    d.setUint32(t + 32, 1, le);
    d.setUint16(t + 36, focal, le);
    return d.buffer;
  };

  it('reads both byte orders', () => {
    expect(focal35FromExif(jpeg(true, 13))).toBe(13);
    expect(focal35FromExif(jpeg(false, 24))).toBe(24);
  });

  it('ignores missing, absurd and damaged data', () => {
    expect(focal35FromExif(jpeg(true, 0))).toBeNull();
    expect(focal35FromExif(jpeg(true, 26).slice(0, 40))).toBeNull();
    expect(focal35FromExif(new ArrayBuffer(0))).toBeNull();
    expect(
      focal35FromExif(new TextEncoder().encode('not a jpeg').buffer as ArrayBuffer),
    ).toBeNull();
  });
});
