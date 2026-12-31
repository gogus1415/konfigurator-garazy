import { useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import {
  formatNumber,
  frontOverhangOf,
  planBounds,
  roofHeightAt,
  roofRise,
  setbackAt,
  wallAccepts,
  wallPoint,
  type GarageConfig,
  type Opening,
  type Wall,
} from '@garage/shared';
import { useStore } from '../state/store';
import { useT } from '../lib/i18n';
import { DIMENSIONS } from './controls';

type P = [number, number, number];

function segments(pairs: [P, P][]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pairs.flat(2), 3));
  return g;
}

function Label({ at, text }: { at: P; text: string }) {
  return (
    <Html position={at} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
      <div className="dim-label">{text}</div>
    </Html>
  );
}

const NORMALS: Record<Wall, [number, number]> = {
  front: [0, 1],
  back: [0, -1],
  left: [-1, 0],
  right: [1, 0],
};

/** Clear opening of a gate, written on the gate; hidden when seen from behind the wall. */
function GateLabel({
  config,
  opening: o,
  text,
}: {
  config: GarageConfig;
  opening: Opening;
  text: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const p = wallPoint(config, o.wall, o.x, setbackAt(config, o.wall, o.x));
  const [nx, nz] = NORMALS[o.wall];
  useFrame(({ camera }) => {
    const d = (camera.position.x - p.x) * nx + (camera.position.z - p.z) * nz;
    // Seen almost edge-on the label would sit on a neighbouring wall.
    const facing = d / Math.hypot(camera.position.x - p.x, camera.position.z - p.z);
    if (el.current) el.current.style.visibility = facing > 0.25 ? 'visible' : 'hidden';
  });
  return (
    <Html
      position={[p.x + nx * 0.08, o.height * 0.4, p.z + nz * 0.08]}
      center
      zIndexRange={[10, 0]}
      style={{ pointerEvents: 'none' }}
    >
      <div className="dim-label" ref={el} data-testid="gate-label">
        {text}
      </div>
    </Html>
  );
}

/** Dimension lines in metres, toggled from the toolbar. */
export function DimensionLines() {
  const config = useStore((s) => s.config);
  const tenant = useStore((s) => s.tenant)!;
  const { t, lang } = useT();
  const { width: W, length: L, height: H } = config;
  const ridge = H + roofRise(config, tenant.catalog.roof);
  const off = 0.75;
  const tick = 0.12;
  const y = 0.02;
  // The lines stand on the two sides facing the camera, outside canopies and the overhang.
  const [facing, setFacing] = useState({ x: 1, z: 1 });
  useFrame(({ camera }) => {
    // Straight in front of a wall the lines stay where they are instead of flickering.
    const side = (v: number, now: number) => (Math.abs(v) < 0.5 ? now : Math.sign(v));
    const x = side(camera.position.x, facing.x);
    const z = side(camera.position.z, facing.z);
    if (x !== facing.x || z !== facing.z) setFacing({ x, z });
  });
  const b = planBounds(config);
  const front = b.maxZ + frontOverhangOf(config) * 0.6 + off;
  const back = b.minZ - off;
  /** Garage wall lines nearest to the camera. */
  const wx = (W / 2) * facing.x;
  const wz = (L / 2) * facing.z;
  const fz = facing.z > 0 ? front : back;
  const bz = facing.z > 0 ? back : front;
  const rx = facing.x > 0 ? b.maxX + off : b.minX - off;
  const hx = -wx - off * 0.7 * facing.x;
  // On a single slope each corner has its own height: show the one at this corner.
  const hc = roofHeightAt(config, tenant.catalog.roof, -wx, wz);

  const geo = useMemo(() => {
    const { x: sx, z: sz } = facing;
    const pairs: [P, P][] = [
      // Width
      [
        [-W / 2, y, fz],
        [W / 2, y, fz],
      ],
      [
        [-W / 2, y, wz + 0.1 * sz],
        [-W / 2, y, fz + tick * sz],
      ],
      [
        [W / 2, y, wz + 0.1 * sz],
        [W / 2, y, fz + tick * sz],
      ],
      // Length
      [
        [rx, y, -L / 2],
        [rx, y, L / 2],
      ],
      [
        [wx + 0.1 * sx, y, -L / 2],
        [rx + tick * sx, y, -L / 2],
      ],
      [
        [wx + 0.1 * sx, y, L / 2],
        [rx + tick * sx, y, L / 2],
      ],
      // Wall height at the outer corner of the wall seen from the front
      [
        [hx, 0, wz],
        [hx, hc, wz],
      ],
      [
        [hx - tick * sx, 0, wz],
        [-wx - 0.05 * sx, 0, wz],
      ],
      [
        [hx - tick * sx, hc, wz],
        [-wx - 0.05 * sx, hc, wz],
      ],
    ];
    if (config.roof.type === 'gable') {
      pairs.push(
        [
          [0, 0, bz],
          [0, ridge, bz],
        ],
        [
          [-tick, ridge, bz],
          [tick, ridge, bz],
        ],
        [
          [0, ridge, bz],
          [0, ridge, -wz - 0.1 * sz],
        ],
      );
    }
    return segments(pairs);
  }, [W, L, hc, ridge, config.roof.type, facing, wx, wz, fz, rx, hx, bz]);

  // On a phone the line itself says what is measured; words would cover the garage.
  const compact = useThree((s) => s.size.width < 640);
  const named = (key: 'dim.width' | 'dim.length' | 'dim.ridge', v: number) =>
    compact ? m(v) : `${t(key)} ${m(v)}`;
  const m = (v: number) => `${formatNumber(lang, v)} m`;
  return (
    <group name={DIMENSIONS}>
      <lineSegments geometry={geo}>
        <lineBasicMaterial color="#1e2226" transparent opacity={0.75} />
      </lineSegments>
      <Label at={[0, y, fz]} text={named('dim.width', W)} />
      <Label at={[rx, y, 0]} text={named('dim.length', L)} />
      <Label at={[hx, hc * 0.72, wz]} text={m(hc)} />
      {config.roof.type === 'gable' && (
        <Label at={[0, ridge + 0.25, bz]} text={named('dim.ridge', ridge)} />
      )}
      {config.openings
        .filter((o) => o.type === 'gate' && wallAccepts(config, o.wall, o.type))
        .map((o) => (
          <GateLabel
            key={o.id}
            config={config}
            opening={o}
            text={`${compact ? '' : `${t('dim.clearOpening')} `}${formatNumber(lang, o.width)} × ${m(o.height)}`}
          />
        ))}
    </group>
  );
}
