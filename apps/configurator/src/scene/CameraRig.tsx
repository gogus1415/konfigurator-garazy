import { useEffect, useRef } from 'react';
import { CameraControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import {
  annexesOf,
  frontOverhangOf,
  planBounds,
  roofRise,
  type GarageConfig,
  type Wall,
} from '@garage/shared';
import { MathUtils, type PerspectiveCamera } from 'three';
import { useStore, type CameraPreset } from '../state/store';
import { REDUCED_MOTION } from '../lib/env';
import { controlsRef } from './controls';

const DIR: Record<Wall, [number, number]> = {
  front: [0, 1],
  back: [0, -1],
  left: [-1, 0],
  right: [1, 0],
};

/** Distance that fits a sphere of radius r into the camera frustum. */
function fitDistance(r: number, camera: PerspectiveCamera): number {
  const vfov = MathUtils.degToRad(camera.fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  const fov = Math.min(vfov, hfov);
  return (r / Math.sin(fov / 2)) * 0.98;
}

/** What has to fit in the picture: the building and the roof reaching out at the front. */
function viewBounds(config: GarageConfig) {
  const b = planBounds(config);
  return { ...b, maxZ: b.maxZ + frontOverhangOf(config) };
}

export function presetPose(
  preset: CameraPreset,
  config: GarageConfig,
  ridge: number,
  camera: PerspectiveCamera,
  wall?: Wall,
  margin = 1,
): { pos: [number, number, number]; target: [number, number, number] } {
  const b = viewBounds(config);
  const W = b.maxX - b.minX;
  const L = b.maxZ - b.minZ;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const r = 0.5 * Math.hypot(W, L, ridge);
  const D = fitDistance(r, camera) * margin;
  const ty = Math.min(ridge * 0.45, 1.4);
  const target: [number, number, number] = [cx, ty, cz];
  const at = (x: number, y: number, z: number): [number, number, number] => [cx + x, y, cz + z];
  switch (preset) {
    case 'front': {
      const [dx, dz] = DIR[wall ?? 'front'];
      const half = dx !== 0 ? W / 2 : L / 2;
      const along = dx !== 0 ? L : W;
      const d = Math.max(fitDistance(0.5 * Math.hypot(along, ridge), camera) * 1.3, half + 3);
      return { pos: at(dx * (half + d * 0.85), 1.6, dz * (half + d * 0.85)), target };
    }
    case 'side':
      return { pos: at(D * (margin > 1 ? 1.06 : 0.95) + W * 0.3, 2.0, -L * 0.1), target };
    case 'back':
      return { pos: at(-D * 0.62, 2.6, -D * 0.8), target };
    case 'roof':
      return { pos: at(D * 0.55, D * 0.72, D * 0.62), target };
    case 'top':
      return { pos: at(0.001, D * 1.25, 0.001), target: [cx, 0, cz] };
    case 'threeQuarter':
    default:
      return { pos: at(D * 0.66, 2.2 + r * 0.25, D * 0.8), target };
  }
}

export function CameraRig() {
  const ref = useRef<CameraControls>(null);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const request = useStore((s) => s.camera);
  const dragging = useStore((s) => s.dragging);
  // While sizing the garage, keep it framed as it grows or shrinks.
  const dimsKey = useStore((s) =>
    s.step === 'model' || s.step === 'dimensions' || s.step === 'roof'
      ? `${s.config.width}x${s.config.length}x${s.config.height}:${s.config.roof.type}${s.config.roof.pitch ?? ''}/${s.config.roof.frontOverhang ?? ''}:${annexesOf(
          s.config,
        )
          .map((a) => a.side + a.width)
          .join()}:${s.config.house ?? ''}`
      : '',
  );
  const first = useRef(true);

  useEffect(() => {
    const controls = ref.current;
    if (!controls) return;
    controlsRef.current = controls;
    const { config, tenant } = useStore.getState();
    if (!tenant) return;
    const ridge = config.height + roofRise(config, tenant.catalog.roof);
    const b = viewBounds(config);
    const r = 0.5 * Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ, ridge);
    controls.minDistance = Math.max(2.5, r * 1.1);
    controls.maxDistance = Math.min(60, r * 7 + 6);
    // Dimension labels stand outside the building and need room of their own.
    const margin = useStore.getState().showDims ? (size.width < 640 ? 1.2 : 1.08) : 1;
    const pose = presetPose(request.preset, config, ridge, camera, request.wall, margin);
    void controls.setLookAt(...pose.pos, ...pose.target, !first.current && !REDUCED_MOTION);
    first.current = false;
    // Size is a dependency so a resize re-fits the current view.
  }, [request, camera, size.width, size.height, dimsKey]);

  useEffect(() => () => void (controlsRef.current = null), []);

  return (
    <CameraControls
      ref={ref}
      makeDefault
      enabled={!dragging}
      minPolarAngle={0.05}
      maxPolarAngle={Math.PI / 2 - 0.04}
      smoothTime={0.35}
      draggingSmoothTime={0.08}
      dollySpeed={0.6}
      truckSpeed={0}
    />
  );
}
