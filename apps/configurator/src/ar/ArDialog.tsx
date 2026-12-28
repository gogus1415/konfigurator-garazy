import { createElement, useEffect, useRef, useState } from 'react';
import { Download, ScanLine, X } from 'lucide-react';
import { useStore, useTenant } from '../state/store';
import { uploadArModel } from '../lib/api';
import { useT } from '../lib/i18n';
import { shareLink } from '../lib/url';
import { ICON } from '../components/controls';
import { buildExportModel, exportGlb, exportUsdz, isIOS, needsSceneViewer } from './export';

type ModelViewerElement = HTMLElement & { canActivateAR?: boolean; activateAR?: () => void };

export default function ArDialog() {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const setAr = useStore((s) => s.setAr);
  const { t } = useT();
  const [glbUrl, setGlbUrl] = useState<string | null>(null);
  const [publicUrl, setPublicUrl] = useState<string | null>(null);
  const [usdzUrl, setUsdzUrl] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [canAr, setCanAr] = useState<boolean | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const viewer = useRef<ModelViewerElement | null>(null);

  // Export the current configuration (GLB for WebXR / Scene Viewer, USDZ for iOS).
  useEffect(() => {
    let alive = true;
    const urls: string[] = [];
    void (async () => {
      try {
        await import('@google/model-viewer/dist/model-viewer.min.js');
        const root = buildExportModel(config, tenant.catalog);
        const blob = await exportGlb(root);
        const glb = URL.createObjectURL(blob);
        urls.push(glb);
        const remote = (await needsSceneViewer()) ? await uploadArModel(tenant.slug, blob) : null;
        if (!alive) return;
        setPublicUrl(remote);
        setGlbUrl(glb);
        if (isIOS()) {
          const usdz = URL.createObjectURL(await exportUsdz(root));
          urls.push(usdz);
          if (alive) setUsdzUrl(usdz);
        }
      } catch (err) {
        console.error(err);
        if (alive) setError(true);
      }
    })();
    return () => {
      alive = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [config, tenant.catalog, tenant.slug]);

  useEffect(() => {
    const el = viewer.current;
    if (!el || !glbUrl) return;
    const onLoad = () => {
      setReady(true);
      setCanAr(!!el.canActivateAR);
    };
    el.addEventListener('load', onLoad);
    return () => el.removeEventListener('load', onLoad);
  }, [glbUrl]);

  // No AR here: show a QR code that opens this configuration on a phone.
  useEffect(() => {
    if (canAr !== false) return;
    let alive = true;
    void (async () => {
      const [{ default: qrcode }, link] = await Promise.all([
        import('qrcode-generator'),
        shareLink(),
      ]);
      const url = new URL(link);
      url.searchParams.set('ar', '1');
      const q = qrcode(0, 'M');
      q.addData(url.toString());
      q.make();
      if (alive) setQr(q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }));
    })();
    return () => {
      alive = false;
    };
  }, [canAr]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAr(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setAr]);

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="ar-title">
      <div
        className="dialog__box dialog__box--wide"
        style={{ width: 'min(860px, 100%)' }}
        data-testid="ar-dialog"
      >
        <div className="dialog__head">
          <h2 className="dialog__title" id="ar-title">
            {t('ar.title')}
          </h2>
          <button
            type="button"
            className="icon-btn icon-btn--ghost"
            aria-label={t('ar.close')}
            onClick={() => setAr(false)}
          >
            <X {...ICON} aria-hidden />
          </button>
        </div>
        <div className="dialog__body">
          <div className="ar-view">
            {glbUrl ? (
              createElement(
                'model-viewer',
                {
                  ref: viewer,
                  src: publicUrl ?? glbUrl,
                  'ios-src': usdzUrl ?? undefined,
                  alt: tenant.theme.brandName,
                  ar: true,
                  // Scene Viewer fails silently on blob: URLs, so offer it only with a public one.
                  'ar-modes': publicUrl ? 'scene-viewer' : 'webxr quick-look',
                  'ar-scale': 'fixed',
                  'ar-placement': 'floor',
                  'camera-controls': true,
                  'touch-action': 'pan-y',
                  'shadow-intensity': '1',
                  'shadow-softness': '0.8',
                  exposure: '1',
                  'environment-image': 'neutral',
                  'camera-orbit': '35deg 72deg auto',
                  'interaction-prompt': 'none',
                },
                createElement('button', { slot: 'ar-button', style: { display: 'none' } }),
              )
            ) : (
              <div className="loader">
                <div>
                  {error ? t('common.error') : t('ar.preparing')}
                  {!error && <div className="loader__bar" />}
                </div>
              </div>
            )}
          </div>
          {ready && canAr && <p className="hint">{t('ar.hint')}</p>}
          {canAr === false && (
            <div className="ar-qr" data-testid="ar-qr">
              {qr ? (
                <div dangerouslySetInnerHTML={{ __html: qr }} />
              ) : (
                <div style={{ width: 168, height: 168 }} />
              )}
              <p style={{ margin: 0 }}>{t('ar.unsupported')}</p>
            </div>
          )}
        </div>
        <div className="dialog__foot">
          {glbUrl && (
            <a className="btn" href={glbUrl} download="garaz.glb">
              <Download {...ICON} aria-hidden />
              {t('ar.download')}
            </a>
          )}
          {canAr && (
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => viewer.current?.activateAR?.()}
              data-testid="ar-start"
            >
              <ScanLine {...ICON} aria-hidden />
              {t('ar.start')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
