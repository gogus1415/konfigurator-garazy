import { useStore, useTenant } from '../../state/store';
import { useT } from '../../lib/i18n';
import { OptionCard, Swatches } from '../controls';
import { CladdingDiagram } from '../diagrams';

export function WallsStep() {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const setOption = useStore((s) => s.setOption);
  const { t, loc } = useT();
  const { catalog } = tenant;
  return (
    <>
      <h2 className="step-title">{t('step.walls')}</h2>
      <section className="section">
        <h3 className="section-title">{t('walls.cladding')}</h3>
        <div className="options" role="radiogroup" aria-label={t('walls.cladding')}>
          {catalog.claddings
            .filter((c) => c.surface === 'wall')
            .map((c) => (
              <OptionCard
                key={c.id}
                selected={config.wallCladding === c.id}
                onSelect={() => setOption('wallCladding', c.id)}
                title={loc(c.name)}
                testId={`cladding-${c.id}`}
              >
                <CladdingDiagram cladding={c} />
              </OptionCard>
            ))}
        </div>
      </section>
      <section className="section">
        <h3 className="section-title">{t('walls.color')}</h3>
        <Swatches
          name="walls"
          label={t('walls.color')}
          colors={catalog.colors}
          value={config.wallColor}
          onChange={(id) => setOption('wallColor', id)}
        />
      </section>
      <section className="section">
        <h3 className="section-title">{t('walls.trimColor')}</h3>
        <Swatches
          name="trim"
          label={t('walls.trimColor')}
          colors={catalog.colors.filter((c) => c.finish !== 'wood')}
          value={config.trimColor}
          onChange={(id) => setOption('trimColor', id)}
        />
      </section>
    </>
  );
}
