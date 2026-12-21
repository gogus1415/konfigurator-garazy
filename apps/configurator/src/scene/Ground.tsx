import { useMemo } from 'react';
import { planBounds } from '@garage/shared';
import { useStore } from '../state/store';
import { contactShadowTexture, paverTexture } from './textures';

/** Neutral ground, a paver pad under the garage and a soft contact shadow. */
export function Ground({ color }: { color: string }) {
  const config = useStore((s) => s.config);
  const paver = useMemo(() => paverTexture(), []);
  const contact = useMemo(() => contactShadowTexture(), []);
  const b = planBounds(config);
  // Paver pad around the product; it stops at the house wall.
  const m = 0.8;
  const minX = b.minX - (config.house === 'left' ? 0 : m);
  const maxX = b.maxX + (config.house === 'right' ? 0 : m);
  const minZ = b.minZ - (config.house === 'back' ? 0 : m);
  const maxZ = b.maxZ + (config.house === 'front' ? 0 : m);
  const padW = maxX - minX;
  const padL = maxZ - minZ;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const tex = useMemo(() => {
    const t = paver.clone();
    // One texture tile = 0.8 m × 0.8 m (4 × 8 pavers of 20 × 10 cm).
    t.repeat.set(padW / 0.8, padL / 0.8);
    t.needsUpdate = true;
    return t;
  }, [paver, padW, padL]);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.002} receiveShadow>
        <circleGeometry args={[80, 64]} />
        <meshStandardMaterial color={color} roughness={1} metalness={0} />
      </mesh>
      <mesh
        rotation-x={-Math.PI / 2}
        position={[(minX + maxX) / 2, 0, (minZ + maxZ) / 2]}
        receiveShadow
      >
        <planeGeometry args={[padW, padL]} />
        <meshStandardMaterial map={tex} roughness={0.95} metalness={0} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[cx, 0.003, cz]} renderOrder={1}>
        <planeGeometry args={[(b.maxX - b.minX + 0.1) / 0.6, (b.maxZ - b.minZ + 0.1) / 0.6]} />
        <meshBasicMaterial map={contact} transparent opacity={0.45} depthWrite={false} />
      </mesh>
    </group>
  );
}
