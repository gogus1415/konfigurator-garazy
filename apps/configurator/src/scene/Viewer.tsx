import { Suspense, useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { DoorClosed, DoorOpen, Image as ImageIcon, Ruler, ScanLine } from 'lucide-react';
import { planBounds } from '@garage/shared';
import { useStore, useTenant, type CameraPreset } from '../state/store';
import { useT } from '../lib/i18n';
import { CameraRig } from './CameraRig';
import { DimensionLines } from './DimensionLines';
import { GarageObject } from './GarageObject';
import { Ground } from './Ground';
import { Selection } from './Selection';
import { rendererRef } from './controls';
import { EMBED } from '../lib/env';
import { shareLink } from '../lib/url';

/**
 * Embedded on a phone, AR is opened in a top-level tab: Quick Look and Scene Viewer
 * do not start reliably from inside a cross-origin iframe.
 */
function openAr() {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  if (!EMBED || !coarse) {
    useStore.getState().setAr(true);
    return;
  }
  const w = window.open('about:blank', '_blank');
  void shareLink().then((url) => {
    const target = `${url}${url.includes('?') ? '&' : '?'}ar=1`;
    if (w) w.location.href = target;
    else window.top?.location.assign(target);
  });
}

function RegisterRenderer() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    rendererRef.current = { gl, scene, camera, invalidate };
    return () => void (rendererRef.current = null);
  }, [gl, scene, camera, invalidate]);
  return null;
}

function Sun() {
  const config = useStore((s) => s.config);
  const b = planBounds(config);
  const r = Math.max(-b.minX, b.maxX, -b.minZ, b.maxZ) + 4;
  return (
    <directionalLight
      position={[6, 11, 8]}
      intensity={2.1}
      castShadow
      shadow-mapSize={[2048, 2048]}
      shadow-bias={-0.0004}
      shadow-normalBias={0.025}
      shadow-radius={6}
      shadow-camera-left={-r}
      shadow-camera-right={r}
      shadow-camera-top={r}
      shadow-camera-bottom={-r}
      shadow-camera-near={1}
      shadow-camera-far={40}
    />
  );
}

/** Studio-like light without any downloaded HDRI: rendered once into an env map. */
function Studio() {
  return (
    <Environment resolution={256} frames={1}>
      <color attach="background" args={['#c9ced3']} />
      <Lightformer
        form="rect"
        intensity={2.4}
        color="#ffffff"
        position={[0, 6, 0]}
        rotation-x={Math.PI / 2}
        scale={[12, 12, 1]}
      />
      <Lightformer
        form="rect"
        intensity={1.4}
        color="#f4f1ea"
        position={[-8, 3, 4]}
        rotation-y={Math.PI / 2.4}
        scale={[10, 4, 1]}
      />
      <Lightformer
        form="rect"
        intensity={1.1}
        color="#eef3f8"
        position={[8, 2.5, -2]}
        rotation-y={-Math.PI / 2}
        scale={[10, 3, 1]}
      />
      <Lightformer
        form="rect"
        intensity={0.6}
        color="#ffffff"
        position={[0, 1.5, -9]}
        scale={[14, 3, 1]}
      />
      <Lightformer
        form="rect"
        intensity={0.5}
        color="#8a9096"
        position={[0, -3, 0]}
        rotation-x={-Math.PI / 2}
        scale={[20, 20, 1]}
      />
    </Environment>
  );
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

const PRESETS: {
  id: CameraPreset;
  key: 'view.front' | 'view.side' | 'view.threeQuarter' | 'view.top';
}[] = [
  { id: 'front', key: 'view.front' },
  { id: 'side', key: 'view.side' },
  { id: 'threeQuarter', key: 'view.threeQuarter' },
  { id: 'top', key: 'view.top' },
];

export function Viewer() {
  const tenant = useTenant();
  const { t } = useT();
  const showDims = useStore((s) => s.showDims);
  const open = useStore((s) => s.open);
  const camera = useStore((s) => s.camera);
  const [webgl] = useState(hasWebGL);
  const scene = tenant.theme.sceneBackground;
  const accent = tenant.theme.accent;
  const s = useStore.getState;

  return (
    <div className="stage" data-testid="stage">
      {webgl ? (
        <Canvas
          shadows="soft"
          dpr={[1, Math.min(2, window.devicePixelRatio || 1)]}
          frameloop="demand"
          camera={{ fov: 32, near: 0.1, far: 220, position: [9, 4, 11] }}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          aria-label={tenant.theme.brandName}
        >
          <color attach="background" args={[scene]} />
          <fog attach="fog" args={[scene, 28, 70]} />
          <hemisphereLight args={['#ffffff', '#9aa0a6', 0.35]} />
          <Sun />
          <Suspense fallback={null}>
            <Studio />
          </Suspense>
          <Ground color="#dfe2e5" />
          <GarageObject />
          <Selection color={accent} />
          {showDims && <DimensionLines />}
          <CameraRig />
          <RegisterRenderer />
        </Canvas>
      ) : (
        <div className="loader">
          <p style={{ maxWidth: 320, textAlign: 'center' }}>{t('common.webglMissing')}</p>
        </div>
      )}

      <div className="toolbar toolbar--top">
        <div className="toolgroup" role="group" aria-label={t('view.cameraPresets')}>
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={camera.preset === p.id && !camera.wall}
              onClick={() => s().requestCamera(p.id)}
            >
              {t(p.key)}
            </button>
          ))}
        </div>
        <div className="toolgroup">
          <button
            type="button"
            aria-pressed={showDims}
            onClick={() => s().toggleDims()}
            title={t('view.dimensions')}
          >
            <Ruler size={20} strokeWidth={1.75} aria-hidden />
            <span className="tb-label">{t('view.dimensions')}</span>
          </button>
          <button
            type="button"
            aria-pressed={open}
            onClick={() => s().toggleOpen()}
            title={open ? t('view.close') : t('view.open')}
          >
            {open ? (
              <DoorOpen size={20} strokeWidth={1.75} aria-hidden />
            ) : (
              <DoorClosed size={20} strokeWidth={1.75} aria-hidden />
            )}
            <span className="tb-label">{open ? t('view.close') : t('view.open')}</span>
          </button>
        </div>
      </div>

      <div className="stage-actions">
        <button
          type="button"
          className="btn btn--small"
          onClick={() => s().setPhoto(true)}
          aria-label={t('view.photo')}
          data-testid="open-photo"
        >
          <ImageIcon size={20} strokeWidth={1.75} aria-hidden />
          <span className="tb-label">{t('view.photo')}</span>
        </button>
        <button type="button" className="btn btn--small" onClick={openAr} data-testid="open-ar">
          <ScanLine size={20} strokeWidth={1.75} aria-hidden />
          <span className="label-long">{t('view.ar')}</span>
          <span className="label-short">{t('view.arShort')}</span>
        </button>
      </div>
    </div>
  );
}
