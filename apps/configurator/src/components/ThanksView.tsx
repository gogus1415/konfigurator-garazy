import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { describeConfig } from '@garage/shared';
import { useStore, useTenant } from '../state/store';
import { useT } from '../lib/i18n';
import { CallNote } from './CallButton';
import { ICON } from './controls';

export function ThanksView() {
  const tenant = useTenant();
  const thanks = useStore((s) => s.thanks);
  const config = useStore((s) => s.config);
  const reset = useStore((s) => s.reset);
  const { t, loc, lang } = useT();
  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => useStore.getState().setView('configure'), []);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  if (!thanks) return null;
  const rows = describeConfig(config, tenant.catalog, lang);
  return (
    <div
      className="dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="thanks-title"
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div className="dialog__box" style={{ width: 'min(640px, 100%)' }}>
        <div className="dialog__head">
          <h2 className="dialog__title" id="thanks-title">
            {t('thanks.title')}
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
        <div className="dialog__body" data-testid="thanks">
          <div className="thanks__icon">
            <Check {...ICON} aria-hidden />
          </div>
          <p className="step-lead" style={{ marginBottom: 8 }}>
            {loc(tenant.catalog.texts.thankYou)}
          </p>
          <p className="num" style={{ margin: 0 }}>
            {t('thanks.number')}: <strong data-testid="inquiry-number">{thanks.number}</strong>
          </p>
          {thanks.demo && <p className="hint">{t('thanks.demoNote')}</p>}
          {thanks.screenshot && <img className="thanks__shot" src={thanks.screenshot} alt="" />}
          <table className="spec" style={{ marginTop: 12 }}>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <th scope="row">{r.label}</th>
                  <td className="num">{r.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <CallNote />
          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="thanks-link">{t('thanks.link')}</label>
            <div className="link-box">
              <input
                id="thanks-link"
                className="input"
                readOnly
                value={thanks.link}
                onFocus={(e) => e.target.select()}
              />
              <button
                type="button"
                className="btn"
                aria-label={t('summary.copyLink')}
                onClick={() => {
                  void navigator.clipboard?.writeText(thanks.link).then(() => setCopied(true));
                }}
              >
                {copied ? <Check {...ICON} aria-hidden /> : <Copy {...ICON} aria-hidden />}
              </button>
            </div>
          </div>
        </div>
        <div className="dialog__foot">
          <button type="button" className="btn" onClick={reset}>
            {t('thanks.newConfig')}
          </button>
          <button
            ref={closeRef}
            type="button"
            className="btn btn--primary"
            onClick={close}
            data-testid="thanks-close"
          >
            {t('common.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
