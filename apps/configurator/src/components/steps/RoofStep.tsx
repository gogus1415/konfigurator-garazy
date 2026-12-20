import { formatNumber, type MonoSlope } from '@garage/shared';
import { useStore, useTenant } from '../../state/store';
import { useT } from '../../lib/i18n';
import { useMetrics } from '../../lib/hooks';
import { OptionCard, Swatches } from '../controls';
import { CladdingDiagram, RoofDiagram, SlopeDiagram } from '../diagrams';

export function RoofStep() {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const setRoof = useStore((s) => s.setRoof);
  const setOption = useStore((s) => s.setOption);
  const { t, loc, lang } = useT();
  const metrics = useMetrics();
  const { catalog } = tenant;
  return (
    <>
      <h2 className="step-title">{t('step.roof')}</h2>
      <p className="step-lead num">
        {t('roof.pitch')}: {formatNumber(lang, metrics.roofPitchDeg, 1)}° · {t('roof.pitchInfo')}
      </p>

      <section className="section">
        <h3 className="section-title">{t('roof.type')}</h3>
        <div className="options options--2" role="radiogroup" aria-label={t('roof.type')}>
          {catalog.roof.types.map((type) => (
            <OptionCard
              key={type}
              selected={config.roof.type === type}
              onSelect={() => setRoof({ type })}
              title={t(type === 'gable' ? 'roof.gable' : 'roof.mono')}
              testId={`roof-${type}`}
            >
              <RoofDiagram type={type} />
            </OptionCard>
          ))}
        </div>
      </section>

      {config.roof.type === 'mono' && (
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
