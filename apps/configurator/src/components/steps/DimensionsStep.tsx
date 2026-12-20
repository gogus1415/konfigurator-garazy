import { Info } from 'lucide-react';
import { formatNumber } from '@garage/shared';
import { useStore, useTenant } from '../../state/store';
import { useT } from '../../lib/i18n';
import { useIssues, useMetrics } from '../../lib/hooks';
import { DimensionControl, ICON } from '../controls';

export function DimensionsStep() {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const setDimension = useStore((s) => s.setDimension);
  const { t, loc, lang } = useT();
  const metrics = useMetrics();
  const issues = useIssues().filter(
    (i) => i.code.startsWith('range.') || i.code === 'rule.areaNotice',
  );
  const d = tenant.catalog.dimensions;
  return (
    <>
      <h2 className="step-title">{t('step.dimensions')}</h2>
      <p className="step-lead num">
        {t('dim.area')}: {formatNumber(lang, metrics.footprint)} m² · {t('dim.ridge')}:{' '}
        {formatNumber(lang, metrics.ridgeHeight)} m
      </p>
      <DimensionControl
        id="dim-width"
        label={t('dim.width')}
        value={config.width}
        range={d.width}
        onChange={(v) => setDimension('width', v)}
      />
      <DimensionControl
        id="dim-length"
        label={t('dim.length')}
        value={config.length}
        range={d.length}
        onChange={(v) => setDimension('length', v)}
      />
      <DimensionControl
        id="dim-height"
        label={t('dim.height')}
        value={config.height}
        range={d.height}
        onChange={(v) => setDimension('height', v)}
      />
      {issues.map((i) => (
        <div
          key={i.code}
          className={`notice${i.severity === 'error' ? ' notice--error' : ''}`}
          role="status"
        >
          <Info {...ICON} aria-hidden />
          <p>{i.message}</p>
        </div>
      ))}
      <div className="notice">
        <Info {...ICON} aria-hidden />
        <p>{loc(tenant.catalog.texts.permitInfo)}</p>
      </div>
    </>
  );
}
