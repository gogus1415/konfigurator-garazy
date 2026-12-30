import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Group, Plane, Vector3, type Object3D } from 'three';
import { buildGarage, MaterialLibrary, wallFrame, type GarageModel } from '@garage/garage-model';
import { setbackAt, type GarageConfig, type Wall } from '@garage/shared';
import { useStore } from '../state/store';
import { REDUCED_MOTION } from '../lib/env';
import { controlsRef } from './controls';

/** Shared material library: stable across rebuilds (no shader recompiles). */
export const materials = new MaterialLibrary();

function findOpening(obj: Object3D | null): { id: string; wall: Wall } | null {
  let o: Object3D | null = obj;
  while (o) {
    if (o.userData?.openingId)
      return { id: o.userData.openingId as string, wall: o.userData.wall as Wall };
    o = o.parent;
  }
  return null;
}

/** Position along a wall (metres from the wall centre) for a world point. */
function alongWall(wall: Wall, p: Vector3): number {
  switch (wall) {
    case 'front':
      return p.x;
    case 'back':
      return -p.x;
    case 'left':
      return p.z;
    case 'right':
      return -p.z;
  }
}

const NORMALS: Record<Wall, Vector3> = {
  front: new Vector3(0, 0, 1),
  back: new Vector3(0, 0, -1),
  left: new Vector3(-1, 0, 0),
  right: new Vector3(1, 0, 0),
};

/**
 * The garage. Dimensions tween smoothly towards the configured values: the
 * model is rebuilt on each animation frame (cheap, materials are cached).
 */
export function GarageObject() {
  const config = useStore((s) => s.config);
  const open = useStore((s) => s.open);
  const tenant = useStore((s) => s.tenant)!;
  const invalidate = useThree((s) => s.invalidate);
  const root = useMemo(() => new Group(), []);
  const model = useRef<GarageModel | null>(null);
  const shown = useRef<GarageConfig | null>(null);
  const openT = useRef(0);
  const dirty = useRef(true);
  const drag = useRef<{ id: string; wall: Wall; offset: number; plane: Plane } | null>(null);

  useEffect(() => {
    dirty.current = true;
    invalidate();
  }, [config, invalidate]);

  useEffect(() => {
    invalidate();
  }, [open, invalidate]);

  useEffect(
    () => () => {
      model.current?.dispose();
    },
    [],
  );

  useFrame((_, delta) => {
    const target = useStore.getState().config;
    let animating = false;

    // Tween dimensions.
    const prev = shown.current;
    let next: GarageConfig = target;
    if (prev && !REDUCED_MOTION) {
      const k = 1 - Math.exp(-Math.min(delta, 0.05) * 14);
      const step = (a: number, b: number) => {
        const v = a + (b - a) * k;
        if (Math.abs(b - v) < 0.002) return b;
        animating = true;
        return v;
      };
      next = {
        ...target,
        width: step(prev.width, target.width),
        length: step(prev.length, target.length),
        height: step(prev.height, target.height),
      };
    }
    const dimsChanged =
      !prev ||
      prev.width !== next.width ||
      prev.length !== next.length ||
      prev.height !== next.height;

    if (dirty.current || dimsChanged) {
      dirty.current = animating;
      const m = buildGarage(next, tenant.catalog, { materials, open: openT.current });
      model.current?.dispose();
      root.clear();
      root.add(m.root);
      model.current = m;
      shown.current = next;
    }

    // Open / close animation.
    const goal = useStore.getState().open ? 1 : 0;
    if (openT.current !== goal) {
      if (REDUCED_MOTION) openT.current = goal;
      else {
        const dir = Math.sign(goal - openT.current);
        openT.current = Math.min(1, Math.max(0, openT.current + dir * delta * 0.9));
        if (openT.current !== goal) animating = true;
      }
      model.current?.setOpen(openT.current);
    }

    if (animating) invalidate();
  });

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    const hit = findOpening(e.object);
    if (!hit) return;
    e.stopPropagation();
    const state = useStore.getState();
    const opening = state.config.openings.find((o) => o.id === hit.id);
    if (!opening) return;
    state.selectOpening(hit.id);
    if (state.step !== 'openings') state.setStep('openings');
    const f = wallFrame(state.config, hit.wall, setbackAt(state.config, hit.wall, opening.x));
    const plane = new Plane().setFromNormalAndCoplanarPoint(
      NORMALS[hit.wall],
      new Vector3(...f.position),
    );
    const p = new Vector3();
    if (!e.ray.intersectPlane(plane, p)) return;
    drag.current = {
      id: hit.id,
      wall: hit.wall,
      offset: alongWall(hit.wall, p) - opening.x,
      plane,
    };
    const controls = controlsRef.current;
    if (controls) {
      controls.enabled = false;
      controls.cancel?.();
    }
    state.setDragging(true);
    (e.target as unknown as Element).setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    const p = new Vector3();
    if (!e.ray.intersectPlane(d.plane, p)) return;
    useStore.getState().moveOpening(d.id, alongWall(d.wall, p) - d.offset);
  };

  const endDrag = (e: ThreeEvent<PointerEvent>) => {
    if (!drag.current) return;
    drag.current = null;
    (e.target as unknown as Element).releasePointerCapture?.(e.pointerId);
    const controls = controlsRef.current;
    if (controls) controls.enabled = true;
    useStore.getState().setDragging(false);
  };

  return (
    <primitive
      object={root}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        if (findOpening(e.object)) document.body.style.cursor = 'grab';
      }}
      onPointerOut={() => {
        if (!drag.current) document.body.style.cursor = '';
      }}
    />
  );
}
