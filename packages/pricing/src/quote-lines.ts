import {
  describeConfig,
  formatNumber,
  loc,
  t,
  type Catalog,
  type GarageConfig,
  type Lang,
  type QuoteDiscount,
  type QuoteLine,
} from '@garage/shared';
import type { PriceResult } from './price.js';

const WORDS = {
  pl: { transport: 'Transport', each: 'szt.', set: 'kpl.' },
  de: { transport: 'Lieferung', each: 'Stk.', set: 'psch.' },
} as const;

export interface QuoteLineOptions {
  lang: Lang;
  /** Gates, doors and extras as separate lines instead of one price for the building. */
  detailed: boolean;
  /** Amount added to the calculated total (manual correction in the panel). */
  correction?: number;
  /** Price after correction and discount; the difference becomes the offer's discount. */
  final?: number;
}

/** Name of the building on an offer, e.g. "Garaż 3,50 × 5,50 m". */
export function buildingName(config: GarageConfig, lang: Lang): string {
  const f = (v: number) => formatNumber(lang, v);
  return `${t(lang, `product.${config.product}`)} ${f(config.width)} × ${f(config.length)} m`;
}

/**
 * First version of an offer: the internal calculation folded into a few lines a customer
 * understands. Margin is spread over the lines and never shown. `price` is null when the
 * producer has no price list; the lines then start at 0.
 */
export function quoteLinesFromPrice(
  config: GarageConfig,
  catalog: Catalog,
  price: PriceResult | null,
  options: QuoteLineOptions,
): { lines: QuoteLine[]; discount: QuoteDiscount } {
  const { lang } = options;
  const w = WORDS[lang];
  const spec = Object.fromEntries(describeConfig(config, catalog, lang).map((r) => [r.key, r]));
  const size = (v: number) => formatNumber(lang, v);
  const openings = config.openings.map((o) => ({
    key: `opening:${o.id}`,
    name: `${loc(catalog.openings.find((m) => m.id === o.model)?.name, lang) || o.model} ${size(o.width)} × ${size(o.height)} m`,
    unit: w.each as string,
  }));
  const addons = config.addons.map((id) => ({
    key: `addon:${id}`,
    name: loc(catalog.addons.find((a) => a.id === id)?.name, lang) || id,
    unit: w.set as string,
  }));

  const base = Math.max(0, (price?.total ?? 0) + (options.correction ?? 0));
  const transport = Math.min(base, Math.round(price?.transport ?? 0));
  const factor = price && price.materials > 0 ? 1 + price.markup / price.materials : 1;
  const parts = [...openings, ...addons].map((p) => ({
    ...p,
    amount: Math.round((price?.lines.find((l) => l.key === p.key)?.amount ?? 0) * factor),
  }));
  const partsTotal = parts.reduce((s, p) => s + p.amount, 0);
  // A large negative correction can leave nothing for the building itself; then one line is clearer.
  const detailed = options.detailed && partsTotal <= base - transport;

  const description = [
    `${spec.roof!.label}: ${spec.roof!.value}`,
    // An open carport has no wall sheets, only a colour.
    Object.values(config.walls).includes('clad')
      ? `${spec.walls!.label}: ${spec.walls!.value}, ${spec.colors!.value}`
      : `${spec.colors!.label}: ${spec.colors!.value}`,
    ...(detailed ? [] : [[...openings, ...addons].map((p) => p.name).join(', ')]),
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 600);

  const lines: QuoteLine[] = [
    {
      id: 'building',
      name: buildingName(config, lang),
      description,
      quantity: 1,
      unit: w.each,
      unitPrice: base - transport - (detailed ? partsTotal : 0),
    },
    ...(detailed ? parts : []).map((p) => ({
      id: p.key.slice(0, 40),
      name: p.name,
      description: '',
      quantity: 1,
      unit: p.unit,
      unitPrice: p.amount,
    })),
    {
      id: 'transport',
      name: w.transport,
      description: '',
      quantity: 1,
      unit: w.set,
      unitPrice: transport,
    },
  ];
  const discount = Math.max(0, base - (options.final ?? base));
  return { lines, discount: { kind: 'amount', value: discount } };
}
