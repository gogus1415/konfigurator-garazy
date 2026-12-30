import { useState } from 'react';
import { AlertCircle, Check, Image as ImageIcon, Info, Link2 } from 'lucide-react';
import { describeConfig, formatMoney, hasBlockingIssues } from '@garage/shared';
import { useStore, useTenant, type StepId } from '../../state/store';
import { useT } from '../../lib/i18n';
import { useEstimate, useIssues } from '../../lib/hooks';
import { shareLink } from '../../lib/url';
import { CallNote } from '../CallButton';
import { ICON } from '../controls';

function stepForIssue(code: string, openingId?: string): StepId {
  if (code.startsWith('range.')) return 'dimensions';
  if (code.startsWith('annex.')) return 'dimensions';
  if (code === 'opening.wallInfill') return 'walls';
  if (openingId || code.startsWith('opening') || code.startsWith('openings')) return 'openings';
  if (code.startsWith('rule.addon')) return 'addons';
  return 'dimensions';
}

export function SummaryStep() {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const sitePhoto = useStore((s) => s.sitePhoto);
  const { setStep, setPhoto, showToast } = useStore.getState();
  const { t, loc, lang } = useT();
  const issues = useIssues();
  const estimate = useEstimate();
  const [copied, setCopied] = useState(false);
  const rows = describeConfig(config, tenant.catalog, lang);
  const blocking = issues.filter((i) => i.severity === 'error');

  const copy = async () => {
    const url = await shareLink();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      showToast(t('summary.linkCopied'));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t('summary.copyLink'), url);
    }
  };

  return (
    <>
      <h2 className="step-title">{t('summary.title')}</h2>
      <table className="spec" data-testid="spec">
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.label}</th>
              <td className="num">
                {r.value}
                {r.items?.map((it) => (
                  <div key={it} className="muted" style={{ fontSize: 13 }}>
                    {it}
                  </div>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {estimate && (
        <div className="price-box" data-testid="price-range">
          <div>
            <strong className="num">
              {t('summary.priceFrom', {
                min: formatMoney(lang, estimate.min, estimate.currency),
                max: formatMoney(lang, estimate.max, estimate.currency),
              })}
            </strong>
            <p className="hint" style={{ marginTop: 4 }}>
              {loc(tenant.catalog.texts.priceDisclaimer)}
            </p>
          </div>
        </div>
      )}

      {hasBlockingIssues(issues) && (
        <section className="section">
          <h3 className="section-title">{t('summary.issues')}</h3>
          <ul className="issues">
            {blocking.map((i) => (
              <li key={`${i.code}-${i.openingId ?? ''}`} className="notice notice--error">
                <AlertCircle {...ICON} aria-hidden />
                <div>
                  <p>{i.message}</p>
                  <button
                    type="button"
                    className="btn btn--small"
                    style={{ marginTop: 8 }}
                    onClick={() => setStep(stepForIssue(i.code, i.openingId))}
                  >
                    {t(`step.${stepForIssue(i.code, i.openingId)}`)}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="notice">
        <Info {...ICON} aria-hidden />
        <p>{loc(tenant.catalog.texts.permitInfo)}</p>
      </div>

      <CallNote />

      <section className="section">
        <div className="btn-row">
          <button type="button" className="btn btn--small" onClick={() => void copy()}>
            {copied ? <Check {...ICON} aria-hidden /> : <Link2 {...ICON} aria-hidden />}
            {copied ? t('summary.linkCopied') : t('summary.copyLink')}
          </button>
          <button type="button" className="btn btn--small" onClick={() => setPhoto(true)}>
            <ImageIcon {...ICON} aria-hidden />
            {sitePhoto ? t('photo.saved') : t('view.photo')}
          </button>
        </div>
        {sitePhoto && (
          <img
            src={sitePhoto}
            alt={t('photo.saved')}
            style={{
              width: '100%',
              marginTop: 12,
              borderRadius: 'var(--radius)',
              border: '1px solid var(--c-line)',
            }}
          />
        )}
      </section>
    </>
  );
}
