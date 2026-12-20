import { describe, expect, it } from 'vitest';
import {
  applyH,
  defaultCorners,
  homography,
  project,
  solve,
  solveScene,
  type Pt,
} from './homography';

type V3 = [number, number, number];

/** Look-at camera (OpenCV convention) for synthetic tests. */
function lookAt(eye: V3, target: V3): { R: [V3, V3, V3]; t: V3 } {
  const f = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]] as V3;
  const fl = Math.hypot(...f);
  const z: V3 = [f[0] / fl, f[1] / fl, f[2] / fl];
  const up: V3 = [0, 1, 0];
  // x = z × up (right), y = z × x (down)
  let x: V3 = [
    z[1] * up[2] - z[2] * up[1],
    z[2] * up[0] - z[0] * up[2],
    z[0] * up[1] - z[1] * up[0],
  ];
  const xl = Math.hypot(...x);
  x = [x[0] / xl, x[1] / xl, x[2] / xl];
  const y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const R: [V3, V3, V3] = [x, y, z];
  const t: V3 = [
    -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]),
    -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]),
    -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]),
  ];
  return { R, t };
}

describe('linear algebra', () => {
  it('solves a linear system', () => {
    expect(
      solve(
        [
          [2, 1],
          [1, 3],
        ],
        [3, 5],
      )!.map((v) => +v.toFixed(6)),
    ).toEqual([0.8, 1.4]);
    expect(
      solve(
        [
          [1, 1],
          [1, 1],
        ],
        [1, 2],
      ),
    ).toBeNull();
  });

  it('fits a homography through 4 points', () => {
    const src: Pt[] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    const dst: Pt[] = [
      [10, 10],
      [110, 20],
      [100, 120],
      [5, 100],
    ];
    const H = homography(src, dst)!;
    for (let i = 0; i < 4; i++) {
      const p = applyH(H, src[i]!);
      expect(p[0]).toBeCloseTo(dst[i]![0], 6);
      expect(p[1]).toBeCloseTo(dst[i]![1], 6);
    }
  });
});

describe('pose from marked corners', () => {
  const W = 1600;
  const H = 1200;
  const width = 3.5;
  const length = 5.5;
  const ground: V3[] = [
    [-width / 2, 0, length / 2],
    [width / 2, 0, length / 2],
    [width / 2, 0, -length / 2],
    [-width / 2, 0, -length / 2],
  ];

  for (const [name, eye, focal] of [
    ['3/4 view, eye height', [6, 1.7, 9], 1200],
    ['front view, high', [0.5, 4, 10], 1000],
    ['wide lens', [-5, 1.6, 7], 800],
  ] as [string, V3, number][]) {
    it(`recovers the camera: ${name}`, () => {
      const cam = { ...lookAt(eye, [0, 0.5, 0]), focal };
      const image = ground.map((p) => project(cam, p, W, H));
      const pose = solveScene(image, width, length, W, H)!;
      expect(pose).not.toBeNull();
      expect(pose.mirrored).toBe(false);
      expect(pose.error).toBeLessThan(0.5);
      expect(pose.position[0]).toBeCloseTo(eye[0], 1);
      expect(pose.position[1]).toBeCloseTo(eye[1], 1);
      expect(pose.position[2]).toBeCloseTo(eye[2], 1);
      // A point above the ground (ridge) lands where the real camera sees it.
      const ridge: V3 = [0, 2.7, 0];
      const a = project(cam, ridge, W, H);
      const b = project(pose, ridge, W, H);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(3);
    });
  }

  it('handles corners marked in mirrored order', () => {
    const cam = { ...lookAt([6, 1.7, -9], [0, 0.5, 0]), focal: 1200 };
    // Camera behind the garage, but corners labelled as if seen from the front.
    const image = ground.map((p) => project(cam, [p[0], 0, -p[2]], W, H));
    const pose = solveScene(image, width, length, W, H);
    expect(pose).not.toBeNull();
    expect(pose!.position[1]).toBeGreaterThan(0);
  });

  it('rejects degenerate input', () => {
    const image: Pt[] = [
      [10, 10],
      [10, 10],
      [10, 10],
      [10, 10],
    ];
    expect(solveScene(image, 3, 5, W, H)).toBeNull();
  });
});

describe('default corners', () => {
  it('lie inside the photo and solve to a camera at eye height', () => {
    const c = defaultCorners(3.5, 5.5, 1600, 1200);
    for (const [u, v] of c) {
      expect(u).toBeGreaterThan(0);
      expect(u).toBeLessThan(1);
      expect(v).toBeGreaterThan(0.3);
    }
    const pose = solveScene(
      c.map(([u, v]) => [u * 1600, v * 1200] as Pt),
      3.5,
      5.5,
      1600,
      1200,
    )!;
    expect(pose.position[1]).toBeCloseTo(1.6, 1);
  });
});
