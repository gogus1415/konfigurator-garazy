import { garageMetrics } from './geometry.js';
import { formatNumber, loc, t } from './i18n.js';
import type { Catalog, GarageConfig, Lang } from './schemas.js';
import { openingLabel } from './validation.js';

export interface SpecRow {
  key: string;
  label: string;
  value: string;
  /** Optional detail lines (e.g. one per opening). */
  items?: string[];
}

/** Human-readable specification used by the summary, e-mails, panel and CSV. */
export function describeConfig(config: GarageConfig, catalog: Catalog, lang: Lang): SpecRow[] {
  const m = garageMetrics(config, catalog.roof);
  const f = (v: number, d = 2) => formatNumber(lang, v, d);
  const name = (list: { id: string; name: { pl: string; de?: string } }[], id: string) =>
    loc(list.find((x) => x.id === id)?.name, lang) || id;
  const colorName = (id: string) => {
    const c = catalog.colors.find((x) => x.id === id);
    if (!c) return id;
    return c.code ? `${c.code} ${loc(c.name, lang)}` : loc(c.name, lang);
  };
  const roofType =
    config.roof.type === 'gable'
      ? t(lang, 'roof.gable')
      : `${t(lang, 'roof.mono')}, ${t(lang, `roof.slope.${config.roof.slope}`).toLowerCase()}`;

  const openings = config.openings.map((o) => {
    const model = catalog.openings.find((x) => x.id === o.model);
    const len = o.wall === 'front' || o.wall === 'back' ? config.width : config.length;
    const fromLeft = o.x - o.width / 2 + len / 2;
    return `${openingLabel(config, o, lang)}: ${loc(model?.name, lang) || o.model}, ${f(o.width)} × ${f(
      o.height,
    )} m, ${t(lang, 'openings.wall').toLowerCase()} ${t(lang, `wall.${o.wall}`).toLowerCase()}, ${t(
      lang,
      'openings.fromLeft',
      { value: f(fromLeft) },
    )}`;
  });

  return [
    {
      key: 'dimensions',
      label: t(lang, 'summary.dimensions'),
      value: `${f(config.width)} × ${f(config.length)} m, ${t(lang, 'dim.height').toLowerCase()} ${f(
        config.height,
      )} m`,
      items: [
        `${t(lang, 'dim.area')}: ${f(m.footprint)} m²`,
        `${t(lang, 'dim.ridge')}: ${f(m.ridgeHeight)} m`,
      ],
    },
    {
      key: 'roof',
      label: t(lang, 'summary.roof'),
      value: `${roofType}, ${f(m.roofPitchDeg, 1)}°`,
      items: [name(catalog.claddings, config.roofCladding)],
    },
    {
      key: 'walls',
      label: t(lang, 'summary.walls'),
      value: name(catalog.claddings, config.wallCladding),
    },
    {
      key: 'colors',
      label: t(lang, 'summary.colors'),
      value: colorName(config.wallColor),
      items: [
        `${t(lang, 'summary.roof')}: ${colorName(config.roofColor)}`,
        `${t(lang, 'walls.trimColor')}: ${colorName(config.trimColor)}`,
      ],
    },
    {
      key: 'openings',
      label: t(lang, 'summary.openings'),
      value: openings.length ? String(openings.length) : t(lang, 'summary.none'),
      items: openings,
    },
    {
      key: 'addons',
      label: t(lang, 'summary.addons'),
      value: config.addons.length
        ? config.addons.map((id) => name(catalog.addons, id)).join(', ')
        : t(lang, 'summary.none'),
    },
  ];
}

/** One-line description, e.g. "3,50 × 5,50 m · 19,25 m²". */
export function shortDescription(config: GarageConfig, lang: Lang): string {
  const f = (v: number) => formatNumber(lang, v);
  return `${f(config.width)} × ${f(config.length)} m · ${f(config.width * config.length)} m²`;
}
