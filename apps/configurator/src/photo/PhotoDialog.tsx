import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { Download, ImagePlus, RotateCcw, X } from 'lucide-react';
import { useStore, useTenant } from '../state/store';
import { useT } from '../lib/i18n';
import { ICON } from '../components/controls';
import { defaultCorners, solveScene, type Pt } from './homography';
import { PhotoComposer } from './composer';

const MAX_SIDE = 1600;
const CORNERS = ['fl', 'fr', 'br', 'bl'] as const;

/** Load a user photo, honour EXIF orientation, downscale and drop metadata. */
async function loadPhoto(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bitmap.width * k);
  c.height = Math.round(bitmap.height * k);
  c.getContext('2d')!.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  return c;
}

export default function PhotoDialog() {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const { setPhoto, setSitePhoto, showToast } = useStore.getState();
  const { t } = useT();
  const [photo, setPhotoCanvas] = useState<HTMLCanvasElement | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [corners, setCorners] = useState<Pt[]>(() =>
    defaultCorners(config.width, config.length, 4, 3),
  );
  const [rotation, setRotation] = useState(0);
  const [scale, setScale] = useState(1);
  const [unsolved, setUnsolved] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const composer = useRef<PhotoComposer | null>(null);
  const drag = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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

  // Re-solve and render whenever inputs change.
  useEffect(() => {
    const c = composer.current;
    if (!c || !photo) return;
    const px = corners.map(([x, y]) => [x * photo.width, y * photo.height] as Pt);
    const pose = solveScene(px, config.width, config.length, photo.width, photo.height);
    setUnsolved(!pose);
    if (!pose) return;
    const id = requestAnimationFrame(() => {
      c.update(pose, rotation, scale, pose.mirrored);
      c.render();
    });
    return () => cancelAnimationFrame(id);
  }, [corners, rotation, scale, photo, config]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const canvas = await loadPhoto(file);
    setPhotoCanvas(canvas);
    setPhotoUrl(canvas.toDataURL('image/jpeg', 0.92));
    setCorners(defaultCorners(config.width, config.length, canvas.width, canvas.height));
    setRotation(0);
    setScale(1);
  };

  const toNormalized = (e: PointerEvent): Pt | null => {
    const r = areaRef.current?.getBoundingClientRect();
    if (!r) return null;
    return [
      Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    ];
  };

  const onHandleDown = (i: number) => (e: PointerEvent<HTMLButtonElement>) => {
    drag.current = i;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onHandleMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (drag.current === null) return;
    const p = toNormalized(e);
    if (!p) return;
    const i = drag.current;
    setCorners((cs) => cs.map((c, k) => (k === i ? p : c)));
  };
  const onHandleUp = () => {
    drag.current = null;
  };
  const onHandleKey = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 0.02 : 0.005;
    const d: Record<string, Pt> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const delta = d[e.key];
    if (!delta) return;
    e.preventDefault();
    setCorners((cs) =>
      cs.map((c, k) =>
        k === i
          ? [Math.min(1, Math.max(0, c[0] + delta[0])), Math.min(1, Math.max(0, c[1] + delta[1]))]
          : c,
      ),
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

  const polygon = corners.map(([x, y]) => `${x * 100},${y * 100}`).join(' ');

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
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          {!photo ? (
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
            <>
              <p className="hint" style={{ marginTop: 0, marginBottom: 12 }}>
                {t('photo.cornersHint')}
              </p>
              <div
                className="photo-area"
                ref={areaRef}
                style={{ aspectRatio: `${photo.width} / ${photo.height}` }}
              >
                {photoUrl && <img src={photoUrl} alt="" draggable={false} />}
                <canvas ref={canvasRef} className={unsolved ? 'is-hidden' : undefined} />
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
                  <polygon points={polygon} />
                </svg>
                {corners.map(([x, y], i) => (
                  <button
                    key={CORNERS[i]}
                    type="button"
                    className={`photo-handle photo-handle--${CORNERS[i]}`}
                    style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
                    aria-label={t(`photo.corner.${CORNERS[i]!}`)}
                    title={t(`photo.corner.${CORNERS[i]!}`)}
                    onPointerDown={onHandleDown(i)}
                    onPointerMove={onHandleMove}
                    onPointerUp={onHandleUp}
                    onPointerCancel={onHandleUp}
                    onKeyDown={onHandleKey(i)}
                    data-testid={`corner-${CORNERS[i]}`}
                  >
                    <span />
                  </button>
                ))}
              </div>
              <div className="photo-controls">
                <div className="field">
                  <label htmlFor="photo-rot">
                    {t('photo.rotate')} <span className="num muted">{rotation}°</span>
                  </label>
                  <input
                    id="photo-rot"
                    className="range"
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={rotation}
                    style={{ ['--fill' as string]: `${((rotation + 180) / 360) * 100}%` }}
                    onChange={(e) => setRotation(Number(e.target.value))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="photo-scale">
                    {t('photo.scale')} <span className="num muted">{Math.round(scale * 100)}%</span>
                  </label>
                  <input
                    id="photo-scale"
                    className="range"
                    type="range"
                    min={0.5}
                    max={1.5}
                    step={0.01}
                    value={scale}
                    style={{ ['--fill' as string]: `${(scale - 0.5) * 100}%` }}
                    onChange={(e) => setScale(Number(e.target.value))}
                  />
                </div>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn--small"
                    onClick={() => {
                      setCorners(
                        defaultCorners(config.width, config.length, photo.width, photo.height),
                      );
                      setRotation(0);
                      setScale(1);
                    }}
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
                </div>
              </div>
            </>
          )}
        </div>
        {photo && (
          <div className="dialog__foot">
            <button type="button" className="btn" onClick={download}>
              <Download {...ICON} aria-hidden />
              {t('photo.download')}
            </button>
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
