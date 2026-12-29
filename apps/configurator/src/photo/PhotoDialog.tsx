import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { Download, ImagePlus, MoveHorizontal, MoveVertical, RotateCcw, X } from 'lucide-react';
import { planBounds } from '@garage/shared';
import { useStore, useTenant } from '../state/store';
import { useT } from '../lib/i18n';
import { ICON } from '../components/controls';
import {
  cameraFor,
  clampPlacement,
  defaultPlacement,
  focal35FromExif,
  footprintCorners,
  moveTo,
  normalizeAngle,
  originPixel,
  photoFrame,
  placePoint,
  project,
  projectSegment,
  setHorizon,
  SIZE_MAX,
  SIZE_MIN,
  type Placement,
  type Pt,
} from './placement';
import { PhotoComposer } from './composer';

const MAX_SIDE = 1600;
/** Metres of ground grid drawn on each side of the garage. */
const GRID = 4;
const DEG_PER_PX = 0.6;

/** Load a user photo, honour EXIF orientation, downscale and drop metadata. */
async function loadPhoto(file: File) {
  // The Exif block sits at the start of the file and is at most 64 KB.
  const focal35 = focal35FromExif(await file.slice(0, 256 * 1024).arrayBuffer());
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bitmap.width * k);
  c.height = Math.round(bitmap.height * k);
  c.getContext('2d')!.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  return { photo: c, frame: photoFrame(c.width, c.height, focal35) };
}

type HorizonPart = 'left' | 'right' | 'both';

export default function PhotoDialog() {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const session = useStore((s) => s.photoSession);
  const { setPhoto, setSitePhoto, setPhotoSession, showToast } = useStore.getState();
  const { t } = useT();
  const [perspective, setPerspective] = useState(false);
  const [failed, setFailed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const composer = useRef<PhotoComposer | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  /** Fingers on the photo (px of the photo). */
  const pointers = useRef(new Map<number, Pt>());
  const grab = useRef<Pt>([0, 0]);
  const handle = useRef<{ x: number; y: number; from: Placement } | null>(null);

  const photo = session?.photo ?? null;
  const footprint = useMemo(() => planBounds(config), [config]);

  const close = useCallback(() => setPhoto(false), [setPhoto]);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  // Create the renderer once a photo is loaded.
  useEffect(() => {
    if (!photo || !canvasRef.current) return;
    const c = new PhotoComposer(canvasRef.current);
    c.setSize(photo.width, photo.height);
    c.setGarage(config, tenant.catalog);
    composer.current = c;
    return () => {
      c.dispose();
      composer.current = null;
    };
  }, [photo, config, tenant.catalog]);

  useEffect(() => {
    if (!session) return;
    const id = requestAnimationFrame(() => {
      composer.current?.update(session.frame, session.placement);
      composer.current?.render();
    });
    return () => cancelAnimationFrame(id);
  }, [session, config]);

  const change = (fn: (p: Placement) => Placement) => {
    // Read the store, not the render: several pointer events can share a frame.
    const s = useStore.getState().photoSession;
    if (s) setPhotoSession({ ...s, placement: clampPlacement(fn(s.placement), footprint) });
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { photo, frame } = await loadPhoto(file);
      setPhotoSession({
        photo,
        url: photo.toDataURL('image/jpeg', 0.92),
        frame,
        placement: defaultPlacement(frame, footprint, config.height + 0.6),
      });
      setFailed(false);
      setPerspective(false);
    } catch {
      setFailed(true);
    }
  };

  const toPhoto = (e: PointerEvent): Pt => {
    const r = areaRef.current!.getBoundingClientRect();
    return [
      ((e.clientX - r.left) / r.width) * photo!.width,
      ((e.clientY - r.top) / r.height) * photo!.height,
    ];
  };

  const centre = (): Pt => {
    const ps = [...pointers.current.values()];
    return [0, 1].map((i) => ps.reduce((a, p) => a + p[i]!, 0) / ps.length) as Pt;
  };
  /** Remember where the fingers hold the garage, so that it never jumps. */
  const regrab = () => {
    const s = useStore.getState().photoSession;
    if (!s || !pointers.current.size) return;
    const c = centre();
    const o = originPixel(s.frame, s.placement);
    grab.current = [o[0] - c[0], o[1] - c[1]];
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || pointers.current.size === 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, toPhoto(e));
    regrab();
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const before = [...pointers.current.values()];
    if (!pointers.current.has(e.pointerId) || !session) return;
    pointers.current.set(e.pointerId, toPhoto(e));
    const after = [...pointers.current.values()];
    const c = centre();
    change((p) => {
      let next = p;
      if (before.length === 2) {
        const span = (q: Pt[]): Pt => [q[1]![0] - q[0]![0], q[1]![1] - q[0]![1]];
        const [a, b] = [span(before), span(after)];
        const turn = Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0]);
        next = {
          ...p,
          size: p.size * (Math.hypot(...b) / Math.max(1, Math.hypot(...a))),
          rotation: normalizeAngle(p.rotation - normalizeAngle((turn * 180) / Math.PI)),
        };
      }
      const to: Pt = [c[0] + grab.current[0], c[1] + grab.current[1]];
      return moveTo(session.frame, clampPlacement(next, footprint), footprint, to);
    });
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    regrab();
  };
  const onAreaKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || !session) return;
    const step = (e.shiftKey ? 0.03 : 0.006) * session.frame.width;
    const d: Record<string, Pt> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const by = d[e.key];
    if (!by) return;
    e.preventDefault();
    change((p) => {
      const o = originPixel(session.frame, p);
      return moveTo(session.frame, p, footprint, [o[0] + by[0], o[1] + by[1]]);
    });
  };

  const turn = (deg: number) => change((p) => ({ ...p, rotation: p.rotation + deg }));
  const shiftHorizon = (from: Placement, part: HorizonPart, by: number) =>
    change((p) =>
      setHorizon(session!.frame, p, footprint, [
        from.horizon[0] + (part === 'right' ? 0 : by),
        from.horizon[1] + (part === 'left' ? 0 : by),
      ]),
    );

  /** Pointer handlers for the round handles; `move` gets the drag in screen px. */
  const dragHandle = (move: (from: Placement, dx: number, dy: number) => void) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      handle.current = { x: e.clientX, y: e.clientY, from: session!.placement };
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      const h = handle.current;
      if (!h) return;
      e.stopPropagation();
      move(h.from, e.clientX - h.x, e.clientY - h.y);
    },
    onPointerUp: () => {
      handle.current = null;
    },
    onPointerCancel: () => {
      handle.current = null;
    },
  });

  const horizonHandle = (part: HorizonPart, label: string) => {
    const [l, r] = session!.placement.horizon;
    const at = { left: 0.08, both: 0.5, right: 0.92 }[part];
    return (
      <button
        type="button"
        className="photo-handle photo-handle--horizon"
        style={{ left: `${at * 100}%`, top: `${(l + (r - l) * at) * 100}%` }}
        aria-label={label}
        title={label}
        data-testid={`horizon-${part}`}
        {...dragHandle((from, _dx, dy) =>
          shiftHorizon(from, part, dy / areaRef.current!.clientHeight),
        )}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          shiftHorizon(session!.placement, part, e.key === 'ArrowUp' ? -0.005 : 0.005);
        }}
      >
        <MoveVertical {...ICON} aria-hidden />
      </button>
    );
  };

  const result = () => (composer.current && photo ? composer.current.composite(photo) : null);

  const save = () => {
    const png = result();
    if (!png) return;
    setSitePhoto(png);
    showToast(t('photo.saved'));
    close();
  };

  const download = () => {
    const png = result();
    if (!png) return;
    const a = document.createElement('a');
    a.href = png;
    a.download = 'garaz-na-dzialce.png';
    a.click();
  };

  const guides = useMemo(() => {
    if (!session) return null;
    const { frame, placement: p } = session;
    const cam = cameraFor(frame, p.horizon);
    const corners = footprintCorners(footprint).map((c) => project(cam, placePoint(p, c)));
    const outline = corners.filter((c): c is Pt => !!c);
    const low = Math.max(...outline.map((c) => c[1]));
    const mid = outline.reduce((a, c) => a + c[0], 0) / outline.length;
    // Below the garage, but always inside the photo.
    const turnAt: Pt = [
      Math.min(0.9, Math.max(0.1, mid / frame.width)),
      Math.min(0.94, low / frame.height + 0.07),
    ];
    const x0 = Math.floor(footprint.minX) - GRID;
    const x1 = Math.ceil(footprint.maxX) + GRID;
    const z0 = Math.floor(footprint.minZ) - GRID;
    const z1 = Math.ceil(footprint.maxZ) + GRID;
    const grid: [Pt, Pt][] = [];
    const add = (ax: number, az: number, bx: number, bz: number) => {
      const s = projectSegment(cam, placePoint(p, [ax, 0, az]), placePoint(p, [bx, 0, bz]));
      if (s) grid.push(s);
    };
    if (perspective) {
      for (let x = x0; x <= x1; x++) add(x, z0, x, z1);
      for (let z = z0; z <= z1; z++) add(x0, z, x1, z);
    }
    return { outline, turnAt, grid };
  }, [session, footprint, perspective]);

  const p = session?.placement;

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="photo-title">
      <div className="dialog__box dialog__box--wide" data-testid="photo-dialog">
        <div className="dialog__head">
          <h2 className="dialog__title" id="photo-title">
            {t('photo.title')}
          </h2>
          <button
            type="button"
            className="icon-btn icon-btn--ghost"
            aria-label={t('common.close')}
            onClick={close}
          >
            <X {...ICON} aria-hidden />
          </button>
        </div>
        <div className="dialog__body">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="visually-hidden"
            data-testid="photo-input"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {failed && (
            <p className="notice notice--error" role="alert" style={{ display: 'block' }}>
              {t('photo.error')}
            </p>
          )}
          {!session || !p || !guides ? (
            <div className="photo-empty">
              <p className="step-lead">{t('photo.intro')}</p>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => fileRef.current?.click()}
              >
                <ImagePlus {...ICON} aria-hidden />
                {t('photo.choose')}
              </button>
              <p className="hint">{t('photo.privacy')}</p>
            </div>
          ) : (
            <div className="photo-editor">
              <div className="photo-stage">
                <div
                  className="photo-area"
                  ref={areaRef}
                  style={{ ['--ratio' as string]: session.photo.width / session.photo.height }}
                  role="group"
                  aria-label={t('photo.area')}
                  tabIndex={0}
                  onPointerDown={onDown}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  onPointerCancel={onUp}
                  onKeyDown={onAreaKey}
                  data-testid="photo-area"
                >
                  <img src={session.url} alt="" draggable={false} />
                  <canvas ref={canvasRef} />
                  {perspective && (
                    <svg
                      className="photo-guides"
                      viewBox={`0 0 ${session.photo.width} ${session.photo.height}`}
                      aria-hidden
                    >
                      {guides.grid.map(([a, b], i) => (
                        <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
                      ))}
                      <polygon points={guides.outline.map((c) => c.join(',')).join(' ')} />
                      <line
                        className="photo-horizon"
                        x1={0}
                        y1={p.horizon[0] * session.photo.height}
                        x2={session.photo.width}
                        y2={p.horizon[1] * session.photo.height}
                      />
                    </svg>
                  )}
                  {perspective ? (
                    <>
                      {horizonHandle('left', t('photo.horizonLeft'))}
                      {horizonHandle('both', t('photo.horizonLine'))}
                      {horizonHandle('right', t('photo.horizonRight'))}
                    </>
                  ) : (
                    <button
                      type="button"
                      className="photo-handle"
                      style={{
                        left: `${guides.turnAt[0] * 100}%`,
                        top: `${guides.turnAt[1] * 100}%`,
                      }}
                      aria-label={t('photo.turnHandle')}
                      title={t('photo.turnHandle')}
                      data-testid="photo-turn"
                      {...dragHandle((from, dx) =>
                        change((q) => ({ ...q, rotation: from.rotation + dx * DEG_PER_PX })),
                      )}
                      onKeyDown={(e) => {
                        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                        e.preventDefault();
                        turn(e.key === 'ArrowLeft' ? -2 : 2);
                      }}
                    >
                      <MoveHorizontal {...ICON} aria-hidden />
                    </button>
                  )}
                </div>
              </div>
              <div className="photo-controls">
                <p className="hint">
                  {t(perspective ? 'photo.perspectiveHint' : 'photo.dragHint')}{' '}
                  {!perspective && (
                    <span className="photo-touch-hint">{t('photo.dragHintTouch')}</span>
                  )}
                </p>
                <div className="field">
                  <label htmlFor="photo-rot">
                    {t('photo.rotate')} <span className="num muted">{Math.round(p.rotation)}°</span>
                  </label>
                  <input
                    id="photo-rot"
                    className="range"
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={Math.round(p.rotation)}
                    style={{ ['--fill' as string]: `${((p.rotation + 180) / 360) * 100}%` }}
                    onChange={(e) => {
                      // 180° would wrap to the other end of the slider while dragging.
                      const rotation = Math.min(179, Number(e.target.value));
                      change((q) => ({ ...q, rotation }));
                    }}
                  />
                </div>
                <div className="field">
                  <label htmlFor="photo-scale">
                    {t('photo.scale')}{' '}
                    <span className="num muted">{Math.round(p.size * 100)}%</span>
                  </label>
                  <input
                    id="photo-scale"
                    className="range"
                    type="range"
                    min={SIZE_MIN}
                    max={SIZE_MAX}
                    step={0.01}
                    value={p.size}
                    style={{
                      ['--fill' as string]: `${((p.size - SIZE_MIN) / (SIZE_MAX - SIZE_MIN)) * 100}%`,
                    }}
                    aria-describedby="photo-size-hint"
                    onChange={(e) => {
                      const size = Number(e.target.value);
                      change((q) => ({ ...q, size }));
                    }}
                  />
                  <p className="hint" id="photo-size-hint">
                    {t('photo.sizeHint')}
                  </p>
                </div>
                <div className="btn-row">
                  <button type="button" className="btn btn--small" onClick={() => turn(90)}>
                    {t('photo.turn90')}
                  </button>
                  <button
                    type="button"
                    className="btn btn--small"
                    aria-pressed={perspective}
                    onClick={() => setPerspective(!perspective)}
                    data-testid="photo-perspective"
                  >
                    {t('photo.perspective')}
                  </button>
                  <button
                    type="button"
                    className="btn btn--small"
                    onClick={() =>
                      change(() => defaultPlacement(session.frame, footprint, config.height + 0.6))
                    }
                  >
                    <RotateCcw {...ICON} aria-hidden />
                    {t('photo.reset')}
                  </button>
                  <button
                    type="button"
                    className="btn btn--small"
                    onClick={() => fileRef.current?.click()}
                  >
                    <ImagePlus {...ICON} aria-hidden />
                    {t('photo.change')}
                  </button>
                  <button type="button" className="btn btn--small" onClick={download}>
                    <Download {...ICON} aria-hidden />
                    {t('photo.download')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
        {session && (
          <div className="dialog__foot">
            <button
              type="button"
              className="btn btn--primary"
              onClick={save}
              data-testid="photo-save"
            >
              {t('photo.save')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
