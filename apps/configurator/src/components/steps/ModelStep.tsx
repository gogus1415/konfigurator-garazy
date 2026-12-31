import { useState } from 'react';
import { Image as ImageIcon, Info } from 'lucide-react';
import {
  annexesOf,
  formatNumber,
  planBounds,
  PRODUCT_TYPES,
  type GarageConfig,
  type ProductType,
  type Wall,
} from '@garage/shared';
import { useStore, useTenant } from '../../state/store';
import { useT } from '../../lib/i18n';
import { ICON, OptionCard, Segmented } from '../controls';
import { ProductDiagram } from '../diagrams';

const HOUSE_SIDES: Wall[] = ['left', 'right', 'back', 'front'];

export function ModelStep() {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const presetId = useStore((s) => s.presetId);
  const applyPreset = useStore((s) => s.applyPreset);
  const setHouse = useStore((s) => s.setHouse);
  const setPhoto = useStore((s) => s.setPhoto);
  const { t, loc, lang } = useT();
  const presets = tenant.catalog.presets;
  const products = PRODUCT_TYPES.filter((p) => presets.some((x) => x.product === p));
  const [product, setProduct] = useState<ProductType>(
    products.includes(config.product) ? config.product : (products[0] ?? 'garage'),
  );
  // A model chosen from outside (page for companies) brings its own group into view.
  const [seenPreset, setSeenPreset] = useState(presetId);
  if (presetId !== seenPreset) {
    setSeenPreset(presetId);
    if (presetId && products.includes(config.product)) setProduct(config.product);
  }
  const shown = presets.filter((p) => p.product === product);
  const attached = config.house !== null;
  const canopies = annexesOf(config).map((a) => a.side);
  const sides = HOUSE_SIDES.filter((w) => !canopies.includes(w));
  const size = (c: GarageConfig) => {
    const b = planBounds(c);
    return `${formatNumber(lang, b.maxX - b.minX)} × ${formatNumber(lang, b.maxZ - b.minZ)} m`;
  };

  return (
    <>
      <h2 className="step-title">{t('model.title')}</h2>
      <p className="step-lead">{t('model.info')}</p>

      {products.length > 1 && (
        <section className="section">
          <Segmented
            label={t('summary.product')}
            value={product}
            options={products.map((p) => ({ value: p, label: t(`product.${p}`) }))}
            onChange={setProduct}
          />
        </section>
      )}

      {shown.length > 0 && (
        <section className="section">
          <div className="options options--2" role="radiogroup" aria-label={t('model.title')}>
            {shown.map((p) => (
              <OptionCard
                key={p.id}
                selected={presetId === p.id}
                onSelect={() => applyPreset(p.id)}
                title={loc(p.name)}
                meta={`${size(p.config)}${p.description ? ` · ${loc(p.description)}` : ''}`}
                testId={`preset-${p.id}`}
              >
                <ProductDiagram config={p.config} />
              </OptionCard>
            ))}
          </div>
        </section>
      )}

      <section className="section">
        <h3 className="section-title">{t('house.title')}</h3>
        <div className="stack">
          <Segmented
            label={t('house.title')}
            value={attached ? 'attached' : 'none'}
            options={[
              { value: 'none', label: t('house.none') },
              { value: 'attached', label: t('house.attached') },
            ]}
            onChange={(v) => setHouse(v === 'none' ? null : (sides[0] ?? 'left'))}
          />
          {attached && (
            <>
              <h4 className="field-label">{t('house.side')}</h4>
              <Segmented
                label={t('house.side')}
                value={config.house!}
                options={sides.map((w) => ({ value: w, label: t(`wall.${w}`) }))}
                onChange={(w) => setHouse(w)}
              />
              <div className="notice">
                <Info {...ICON} aria-hidden />
                <p>{t('house.info')}</p>
              </div>
              <button type="button" className="btn btn--block" onClick={() => setPhoto(true)}>
                <ImageIcon {...ICON} aria-hidden />
                {t('house.photo')}
              </button>
            </>
          )}
        </div>
      </section>
    </>
  );
}
