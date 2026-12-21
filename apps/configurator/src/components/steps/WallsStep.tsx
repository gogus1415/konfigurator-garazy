import { WALL_INFILLS, type Wall } from '@garage/shared';
import { useStore, useTenant } from '../../state/store';
import { useT } from '../../lib/i18n';
import { OptionCard, Segmented, Swatches } from '../controls';
import { CladdingDiagram } from '../diagrams';

export function WallsStep() {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const setOption = useStore((s) => s.setOption);
  const setWallInfill = useStore((s) => s.setWallInfill);
  const { t, loc } = useT();
  const { catalog } = tenant;
  const walls = (['front', 'back', 'left', 'right'] as Wall[]).filter((w) => w !== config.house);
  const infills = [
    ...walls.map((w) => config.walls[w]),
    ...(config.annex ? [config.annex.front, config.annex.back, config.annex.outer] : []),
  ];
  const hasClad = infills.includes('clad');
  const hasWalls = hasClad || infills.includes('slats');
  return (
    <>
      <h2 className="step-title">{t('step.walls')}</h2>
      <section className="section">
        <h3 className="section-title">{t('walls.infill')}</h3>
        <div className="stack">
          {walls.map((w) => (
            <div className="infill-row" key={w}>
              <span className="infill-row__label" id={`infill-${w}`}>
                {t(`wall.${w}`)}
              </span>
              <Segmented
                label={`${t('walls.infill')}: ${t(`wall.${w}`)}`}
                value={config.walls[w]}
                options={WALL_INFILLS.map((i) => ({ value: i, label: t(`infill.${i}`) }))}
                onChange={(i) => setWallInfill(w, i)}
              />
            </div>
          ))}
        </div>
      </section>
      {hasClad && (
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
      )}
      {hasWalls && (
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
      )}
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
