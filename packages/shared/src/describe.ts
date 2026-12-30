import {
  annexEnds,
  annexesOf,
  frontOverhangOf,
  garageMetrics,
  planBounds,
  recessesOf,
} from './geometry.js';
import { formatNumber, loc, t, type MessageKey } from './i18n.js';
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
      : config.roof.type === 'flat'
        ? t(lang, 'roof.flat')
        : `${t(lang, 'roof.mono')}, ${t(lang, `roof.slope.${config.roof.slope}`).toLowerCase()}`;

  const walls = (['front', 'back', 'left', 'right'] as const)
    .filter((w) => config.house !== w)
    .map((w) => `${t(lang, `wall.${w}`)}: ${t(lang, `infill.${config.walls[w]}`).toLowerCase()}`);
  const anyNonClad = walls.length < 4 || Object.values(config.walls).some((v) => v !== 'clad');
  const setup: string[] = [];
  if (config.house)
    setup.push(t(lang, 'house.summary', { wall: t(lang, `wall.${config.house}`).toLowerCase() }));
  for (const a of annexesOf(config)) {
    const outer: MessageKey =
      a.side === 'front' ? 'annex.front' : a.side === 'back' ? 'annex.back' : 'annex.outer';
    setup.push(
      `${t(lang, 'annex.summary', {
        side: t(lang, `annex.at.${a.side}`).toLowerCase(),
        width: f(a.width),
      })} (${[
        ...annexEnds(a).map(
          ([end, infill]) =>
            `${t(lang, `annex.${end}`).toLowerCase()}: ${t(lang, `infill.${infill}`).toLowerCase()}`,
        ),
        `${t(lang, outer).toLowerCase()}: ${t(lang, `infill.${a.outer}`).toLowerCase()}`,
      ].join(', ')})`,
    );
  }
  for (const r of recessesOf(config))
    setup.push(
      t(lang, 'recess.summary', {
        corner: t(lang, `corner.${r.corner}`).toLowerCase(),
        width: f(r.width),
        depth: f(r.depth),
      }),
    );
  const overhang = frontOverhangOf(config);
  const profile =
    catalog.frameProfiles.find((p) => p.id === config.frameProfile) ?? catalog.frameProfiles[0];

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
      key: 'product',
      label: t(lang, 'summary.product'),
      value: t(lang, `product.${config.product}`),
      ...(setup.length ? { items: setup } : {}),
    },
    {
      key: 'dimensions',
      label: t(lang, 'summary.dimensions'),
      value: `${f(config.width)} × ${f(config.length)} m, ${t(lang, 'dim.height').toLowerCase()} ${f(
        config.height,
      )} m`,
      items: [
        `${t(lang, 'dim.area')}: ${f(m.footprint + m.annexFootprint)} m²`,
        `${t(lang, 'dim.ridge')}: ${f(m.ridgeHeight)} m`,
      ],
    },
    {
      key: 'roof',
      label: t(lang, 'summary.roof'),
      value: `${roofType}, ${f(m.roofPitchDeg, 1)}°`,
      items: [
        name(catalog.claddings, config.roofCladding),
        ...(overhang ? [`${t(lang, 'roof.frontOverhang')}: ${f(overhang)} m`] : []),
      ],
    },
    {
      key: 'walls',
      label: t(lang, 'summary.walls'),
      value: name(catalog.claddings, config.wallCladding),
      ...(anyNonClad ? { items: walls } : {}),
    },
    {
      key: 'colors',
      label: t(lang, 'summary.colors'),
      value: colorName(config.wallColor),
      items: [
        `${t(lang, 'summary.roof')}: ${colorName(config.roofColor)}`,
        `${t(lang, 'walls.trimColor')}: ${colorName(config.trimColor)}`,
        ...(config.openingColor && config.openingColor !== config.wallColor
          ? [`${t(lang, 'walls.openingColor')}: ${colorName(config.openingColor)}`]
          : []),
        ...(config.slatColor && config.slatColor !== config.wallColor
          ? [`${t(lang, 'walls.slatColor')}: ${colorName(config.slatColor)}`]
          : []),
      ],
    },
    ...(profile
      ? [{ key: 'frame', label: t(lang, 'summary.frame'), value: loc(profile.name, lang) }]
      : []),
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
  const b = planBounds(config);
  const w = b.maxX - b.minX;
  const l = b.maxZ - b.minZ;
  return `${f(w)} × ${f(l)} m · ${f(w * l)} m²`;
}
