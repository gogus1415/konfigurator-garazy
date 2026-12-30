import { useMemo } from 'react';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { wallFrame } from '@garage/garage-model';
import { setbackAt } from '@garage/shared';
import { useStore } from '../state/store';

/** Accent outline around the selected opening. */
export function Selection({ color }: { color: string }) {
  const id = useStore((s) => s.selectedOpening);
  const step = useStore((s) => s.step);
  const config = useStore((s) => s.config);
  const tenant = useStore((s) => s.tenant)!;
  const o = config.openings.find((x) => x.id === id);
  const sill = o ? (tenant.catalog.openings.find((m) => m.id === o.model)?.sill ?? 0) : 0;
  const geo = useMemo(() => {
    if (!o) return null;
    const p = 0.09;
    const x0 = o.x - o.width / 2 - p;
    const x1 = o.x + o.width / 2 + p;
    const y0 = Math.max(0.01, sill - p);
    const y1 = sill + o.height + p;
    const g = new BufferGeometry();
    g.setAttribute(
      'position',
      new Float32BufferAttribute([x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0], 3),
    );
    return g;
  }, [o, sill]);
  if (!o || !geo || step !== 'openings') return null;
  const f = wallFrame(config, o.wall, setbackAt(config, o.wall, o.x));
  return (
    <group position={f.position} rotation-y={f.rotationY}>
      <lineLoop geometry={geo} position-z={0.06}>
        <lineBasicMaterial color={color} />
      </lineLoop>
    </group>
  );
}
