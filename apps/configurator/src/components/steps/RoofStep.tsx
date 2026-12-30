import { annexesOf, formatNumber, pitchOptions, type MonoSlope } from '@garage/shared';
import { useStore, useTenant } from '../../state/store';
import { useT } from '../../lib/i18n';
import { useIssues, useMetrics } from '../../lib/hooks';
import { Info } from 'lucide-react';
import { Choices, ICON, OptionCard, Swatches } from '../controls';
import { CladdingDiagram, RoofDiagram, SlopeDiagram } from '../diagrams';

export function RoofStep() {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const setRoof = useStore((s) => s.setRoof);
  const setOption = useStore((s) => s.setOption);
  const { t, loc, lang } = useT();
  const metrics = useMetrics();
  const { catalog } = tenant;
  const issues = useIssues().filter((i) => i.code.startsWith('rule.addonExcluded'));
  const pitches = pitchOptions(config, catalog.roof);
  const overhangs = catalog.roof.frontOverhangs;
  // A house or a canopy at the front takes the place of the overhang.
  const overhangPossible =
    config.roof.type !== 'flat' &&
    config.house !== 'front' &&
    !annexesOf(config).some((a) => a.side === 'front');
  return (
    <>
      <h2 className="step-title">{t('step.roof')}</h2>
      <p className="step-lead num">
        {t('roof.pitch')}: {formatNumber(lang, metrics.roofPitchDeg, 1)}°
        {!config.roof.pitch && ` · ${t('roof.pitchInfo')}`}
      </p>

      <section className="section">
        <h3 className="section-title">{t('roof.type')}</h3>
        <div
          className={`options ${catalog.roof.types.length === 2 ? 'options--2' : 'options--3'}`}
          role="radiogroup"
          aria-label={t('roof.type')}
        >
          {catalog.roof.types.map((type) => (
            <OptionCard
              key={type}
              selected={config.roof.type === type}
              onSelect={() => setRoof({ type })}
              title={t(`roof.${type}`)}
              testId={`roof-${type}`}
            >
              <RoofDiagram type={type} />
            </OptionCard>
          ))}
        </div>
      </section>

      {config.roof.type === 'flat' && (
        <div className="notice">
          <Info {...ICON} aria-hidden />
          <p>
            {t('roof.flatInfo', {
              pitch: formatNumber(lang, catalog.roof.flatPitchDeg, 0),
            })}
          </p>
        </div>
      )}

      {config.roof.type !== 'gable' && (
        <section className="section">
          <h3 className="section-title">{t('roof.slope')}</h3>
          <div
            className="options"
            role="radiogroup"
            aria-label={t('roof.slope')}
            style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}
          >
            {catalog.roof.monoSlopes.map((slope: MonoSlope) => (
              <OptionCard
                key={slope}
                selected={config.roof.slope === slope}
                onSelect={() => setRoof({ slope })}
                title={t(`roof.slope.${slope}`)}
              >
                <SlopeDiagram slope={slope} />
              </OptionCard>
            ))}
          </div>
        </section>
      )}

      {pitches.length > 0 && (
        <section className="section">
          <h3 className="section-title">{t('roof.pitch')}</h3>
          <Choices
            label={t('roof.pitch')}
            selected={[config.roof.pitch ?? 0]}
            options={[
              { value: 0, label: t('roof.pitchAuto') },
              ...pitches.map((p) => ({ value: p.deg, label: `${p.deg}°`, disabled: !p.fits })),
            ]}
            onSelect={(v) => setRoof({ pitch: v || undefined })}
            testId="roof-pitch"
          />
          {pitches.some((p) => !p.fits) && <p className="hint">{t('roof.pitchTooHigh')}</p>}
        </section>
      )}

      {overhangs.length > 0 && overhangPossible && (
        <section className="section">
          <h3 className="section-title">{t('roof.frontOverhang')}</h3>
          <Choices
            label={t('roof.frontOverhang')}
            selected={[config.roof.frontOverhang ?? 0]}
            options={[
              { value: 0, label: t('roof.frontOverhangNone') },
              ...overhangs.map((v) => ({ value: v, label: `${formatNumber(lang, v)} m` })),
            ]}
            onSelect={(v) => setRoof({ frontOverhang: v || undefined })}
            testId="roof-overhang"
          />
        </section>
      )}

      <section className="section">
        <h3 className="section-title">{t('roof.cladding')}</h3>
        <div className="options options--2" role="radiogroup" aria-label={t('roof.cladding')}>
          {catalog.claddings
            .filter((c) => c.surface === 'roof')
            .map((c) => (
              <OptionCard
                key={c.id}
                selected={config.roofCladding === c.id}
                onSelect={() => setOption('roofCladding', c.id)}
                title={loc(c.name)}
              >
                <CladdingDiagram cladding={c} />
              </OptionCard>
            ))}
        </div>
        {issues.map((i) => (
          <div key={i.code} className="notice notice--error" role="alert">
            <Info {...ICON} aria-hidden />
            <p>{i.message}</p>
          </div>
        ))}
      </section>

      <section className="section">
        <h3 className="section-title">{t('roof.color')}</h3>
        <Swatches
          name="roof"
          label={t('roof.color')}
          colors={catalog.colors}
          value={config.roofColor}
          onChange={(id) => setOption('roofColor', id)}
        />
      </section>
    </>
  );
}
