import { Info } from 'lucide-react';
import {
  annexClearance,
  annexEnds,
  annexesOf,
  CORNERS,
  formatNumber,
  recessAllowed,
  recessesOf,
  recessLimits,
  WALL_INFILLS,
  type Wall,
  type WallInfill,
} from '@garage/shared';
import { useStore, useTenant } from '../../state/store';
import { useT } from '../../lib/i18n';
import { useIssues, useMetrics } from '../../lib/hooks';
import { Choices, DimensionControl, ICON, Segmented } from '../controls';

const ANNEX_SIDES: Wall[] = ['left', 'right', 'back', 'front'];

export function DimensionsStep() {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const setDimension = useStore((s) => s.setDimension);
  const setAnnex = useStore((s) => s.setAnnex);
  const setRecess = useStore((s) => s.setRecess);
  const { t, loc, lang } = useT();
  const metrics = useMetrics();
  const issues = useIssues().filter(
    (i) => /^(range|annex|recess)\./.test(i.code) || i.code === 'rule.areaNotice',
  );
  const d = tenant.catalog.dimensions;
  const annexRange = tenant.catalog.annex?.width;
  const maxAnnexes = tenant.catalog.annex?.maxCount ?? 1;
  const annexes = annexesOf(config);
  const recessSize = tenant.catalog.recess?.size;
  const recesses = recessesOf(config);
  const corners = CORNERS.filter((c) => recessAllowed(config, c));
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
          <h3 className="section-title">
            {t('annex.title')}
            {maxAnnexes > 1 && <small>{t('annex.limit', { max: maxAnnexes })}</small>}
          </h3>
          <Choices
            multiple
            label={t('annex.title')}
            selected={annexes.map((a) => a.side)}
            options={ANNEX_SIDES.filter((s) => s !== config.house).map((s) => ({
              value: s,
              label: t(`annex.at.${s}`),
            }))}
            onSelect={(s) => setAnnex(s, annexes.some((a) => a.side === s) ? null : {})}
            testId="annex-sides"
          />
          {annexes.map((annex) => {
            const clearance = annexClearance(config, tenant.catalog.roof, annex);
            const title = `${t('annex.one')} ${t(`annex.at.${annex.side}`).toLowerCase()}`;
            const [first, second] = annexEnds(annex);
            const outer =
              annex.side === 'front'
                ? t('annex.front')
                : annex.side === 'back'
                  ? t('annex.back')
                  : t('annex.outer');
            const rows = [
              { field: 'front' as const, label: t(`annex.${first![0]}`) },
              { field: 'back' as const, label: t(`annex.${second![0]}`) },
              { field: 'outer' as const, label: outer },
            ];
            return (
              <div className="subsection stack" key={annex.side} role="group" aria-label={title}>
                <h4 className="field-label">{title}</h4>
                <DimensionControl
                  id={`annex-width-${annex.side}`}
                  label={t('annex.width')}
                  value={annex.width}
                  range={annexRange}
                  onChange={(v) => setAnnex(annex.side, { width: v })}
                />
                {rows.map(({ field, label }) => (
                  <div className="infill-row" key={field}>
                    <span className="infill-row__label">{label}</span>
                    <Segmented
                      label={label}
                      value={annex[field]}
                      options={WALL_INFILLS.map((i: WallInfill) => ({
                        value: i,
                        label: t(`infill.${i}`),
                      }))}
                      onChange={(i) => setAnnex(annex.side, { [field]: i })}
                    />
                  </div>
                ))}
                {clearance !== null && (
                  <p className="step-lead num">
                    {t('annex.clearance', { value: formatNumber(lang, clearance) })}
                  </p>
                )}
              </div>
            );
          })}
        </section>
      )}
      {recessSize && config.product === 'garage' && corners.length > 0 && (
        <section className="section">
          <h3 className="section-title">{t('recess.title')}</h3>
          <p className="hint">{t('recess.info')}</p>
          <Choices
            multiple
            label={t('recess.title')}
            selected={recesses.map((r) => r.corner)}
            options={corners.map((c) => {
              const lim = recessLimits(config, c);
              return {
                value: c,
                label: t(`corner.${c}`),
                disabled:
                  !recesses.some((r) => r.corner === c) &&
                  (lim.width < recessSize.min || lim.depth < recessSize.min),
              };
            })}
            onSelect={(c) => setRecess(c, recesses.some((r) => r.corner === c) ? null : {})}
            testId="recess-corners"
          />
          {recesses.map((r) => {
            const lim = recessLimits(config, r.corner);
            const range = (max: number) => ({
              ...recessSize,
              max:
                recessSize.min +
                Math.floor(
                  (Math.min(recessSize.max, max) - recessSize.min) / recessSize.step + 1e-6,
                ) *
                  recessSize.step,
            });
            const title = t(`corner.${r.corner}`);
            return (
              <div className="subsection" key={r.corner} role="group" aria-label={title}>
                <h4 className="field-label">{title}</h4>
                <DimensionControl
                  id={`recess-width-${r.corner}`}
                  label={t('recess.width')}
                  value={r.width}
                  range={range(lim.width)}
                  onChange={(v) => setRecess(r.corner, { width: v })}
                />
                <DimensionControl
                  id={`recess-depth-${r.corner}`}
                  label={t('recess.depth')}
                  value={r.depth}
                  range={range(lim.depth)}
                  onChange={(v) => setRecess(r.corner, { depth: v })}
                />
              </div>
            );
          })}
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
