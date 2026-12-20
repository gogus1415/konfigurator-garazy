import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { formatNumber, roofRise } from '@garage/shared';
import { useStore } from '../state/store';
import { useT } from '../lib/i18n';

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

  const geo = useMemo(() => {
    const fz = L / 2 + off;
    const rx = W / 2 + off;
    const hx = -W / 2 - off * 0.7;
    const pairs: [P, P][] = [
      // Width along the front
      [
        [-W / 2, y, fz],
        [W / 2, y, fz],
      ],
      [
        [-W / 2, y, L / 2 + 0.1],
        [-W / 2, y, fz + tick],
      ],
      [
        [W / 2, y, L / 2 + 0.1],
        [W / 2, y, fz + tick],
      ],
      // Length along the right side
      [
        [rx, y, -L / 2],
        [rx, y, L / 2],
      ],
      [
        [W / 2 + 0.1, y, -L / 2],
        [rx + tick, y, -L / 2],
      ],
      [
        [W / 2 + 0.1, y, L / 2],
        [rx + tick, y, L / 2],
      ],
      // Wall height at the front-left corner
      [
        [hx, 0, L / 2],
        [hx, H, L / 2],
      ],
      [
        [hx - tick, 0, L / 2],
        [-W / 2 - 0.05, 0, L / 2],
      ],
      [
        [hx - tick, H, L / 2],
        [-W / 2 - 0.05, H, L / 2],
      ],
    ];
    if (config.roof.type === 'gable') {
      const bz = -L / 2 - off;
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
          [0, ridge, -L / 2 - 0.1],
        ],
      );
    }
    return segments(pairs);
  }, [W, L, H, ridge, config.roof.type]);

  const m = (v: number) => `${formatNumber(lang, v)} m`;
  return (
    <group>
      <lineSegments geometry={geo}>
        <lineBasicMaterial color="#1e2226" transparent opacity={0.75} />
      </lineSegments>
      <Label at={[0, y, L / 2 + off]} text={`${t('dim.width')} ${m(W)}`} />
      <Label at={[W / 2 + off, y, 0]} text={`${t('dim.length')} ${m(L)}`} />
      <Label at={[-W / 2 - off * 0.7, H / 2, L / 2]} text={m(H)} />
      {config.roof.type === 'gable' && (
        <Label at={[0, ridge + 0.25, -L / 2 - off]} text={`${t('dim.ridge')} ${m(ridge)}`} />
      )}
    </group>
  );
}
