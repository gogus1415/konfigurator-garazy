import { Info } from 'lucide-react';
import { formatNumber } from '@garage/shared';
import { useStore, useTenant } from '../../state/store';
import { useT } from '../../lib/i18n';
import { useIssues, useMetrics } from '../../lib/hooks';
import { WALL_INFILLS, annexClearance, type WallInfill } from '@garage/shared';
import { DimensionControl, ICON, Segmented } from '../controls';

export function DimensionsStep() {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const setDimension = useStore((s) => s.setDimension);
  const setAnnex = useStore((s) => s.setAnnex);
  const { t, loc, lang } = useT();
  const metrics = useMetrics();
  const issues = useIssues().filter(
    (i) =>
      i.code.startsWith('range.') || i.code.startsWith('annex.') || i.code === 'rule.areaNotice',
  );
  const d = tenant.catalog.dimensions;
  const annexRange = tenant.catalog.annex?.width;
  const annex = config.annex;
  const clearance = annexClearance(config, tenant.catalog.roof);
  const annexSides = (['left', 'right'] as const).filter((s) => s !== config.house);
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
      {annexRange && config.product === 'garage' && (
        <section className="section">
          <h3 className="section-title">{t('annex.title')}</h3>
          <div className="stack">
            <Segmented
              label={t('annex.title')}
              value={annex?.side ?? 'none'}
              options={[
                { value: 'none', label: t('annex.none') },
                ...annexSides.map((s) => ({ value: s, label: t(`annex.${s}`) })),
              ]}
              onChange={(v) => setAnnex(v === 'none' ? null : { side: v })}
            />
            {annex && (
              <>
                <DimensionControl
                  id="annex-width"
                  label={t('annex.width')}
                  value={annex.width}
                  range={annexRange}
                  onChange={(v) => setAnnex({ width: v })}
                />
                {(['front', 'back', 'outer'] as const).map((side) => (
                  <div className="infill-row" key={side}>
                    <span className="infill-row__label">{t(`annex.${side}`)}</span>
                    <Segmented
                      label={t(`annex.${side}`)}
                      value={annex[side]}
                      options={WALL_INFILLS.map((i: WallInfill) => ({
                        value: i,
                        label: t(`infill.${i}`),
                      }))}
                      onChange={(i) => setAnnex({ [side]: i })}
                    />
                  </div>
                ))}
                {clearance !== null && (
                  <p className="step-lead num">
                    {t('annex.clearance', { value: formatNumber(lang, clearance) })}
                  </p>
                )}
              </>
            )}
          </div>
        </section>
      )}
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
