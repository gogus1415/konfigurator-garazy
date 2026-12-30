import {
  garageMetrics,
  recessesOf,
  type Catalog,
  type GarageConfig,
  type PriceList,
} from '@garage/shared';
import { estimateDistanceKm } from './distance.js';

export type LineCategory = 'frame' | 'cladding' | 'openings' | 'addons' | 'transport';

export interface PriceLine {
  key: string;
  category: LineCategory;
  label: string;
  quantity: number;
  unit: 'm²' | 'szt.' | 'm' | 'km' | 'kpl.';
  unitPrice: number;
  amount: number;
}

export interface BomLine {
  key: string;
  label: string;
  quantity: number;
  unit: 'm' | 'm²' | 'szt.';
  /** Every BOM line is an estimate; the flag is explicit for the UI. */
  estimate: true;
}

export interface PriceResult {
  currency: PriceList['currency'];
  lines: PriceLine[];
  /** Sum of lines without transport and markup. */
  materials: number;
  markup: number;
  transport: number;
  /** null when the distance could not be estimated. */
  distanceKm: number | null;
  total: number;
  min: number;
  max: number;
  bom: BomLine[];
}

export interface PriceOptions {
  /** Customer postal code used for the transport estimate. */
  postalCode?: string;
  /** Explicit distance (overrides the postal-code estimate). */
  distanceKm?: number;
  /** Country of the customer's postal code, when known (e.g. from the inquiry language). */
  country?: 'PL' | 'DE';
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const roundTo = (v: number, step: number) => Math.round(v / step) * step;

function name(list: { id: string; name: { pl: string } }[], id: string): string {
  return list.find((x) => x.id === id)?.name.pl ?? id;
}

/**
 * Internal price of a configuration. Pure function: same input, same output.
 * Missing price-list entries count as 0 so a half-filled price list never throws.
 */
export function price(
  config: GarageConfig,
  priceList: PriceList,
  catalog: Catalog,
  options: PriceOptions = {},
): PriceResult {
  const m = garageMetrics(config, catalog.roof);
  const lines: PriceLine[] = [];
  const add = (l: Omit<PriceLine, 'amount'>) => {
    const amount = r2(l.quantity * l.unitPrice);
    lines.push({ ...l, quantity: r2(l.quantity), amount });
  };
  const finishOf = (colorId: string) =>
    catalog.colors.find((c) => c.id === colorId)?.finish ?? 'solid';

  add({
    key: 'frame',
    category: 'frame',
    label: 'Konstrukcja stalowa',
    quantity: m.footprint,
    unit: 'm²',
    unitPrice: priceList.framePerM2,
  });
  const profile =
    catalog.frameProfiles.find((p) => p.id === config.frameProfile) ?? catalog.frameProfiles[0];
  const profilePrice = profile ? (priceList.frameProfilePerM2[profile.id] ?? 0) : 0;
  if (profile && profilePrice > 0) {
    add({
      key: 'frame-profile',
      category: 'frame',
      label: `Profil konstrukcji ${profile.name.pl}`,
      quantity: m.footprint,
      unit: 'm²',
      unitPrice: profilePrice,
    });
  }
  const recesses = recessesOf(config).length;
  if (recesses > 0) {
    add({
      key: 'recesses',
      category: 'frame',
      label: 'Wnęki w narożnikach',
      quantity: recesses,
      unit: 'szt.',
      unitPrice: priceList.recessEach,
    });
  }
  if (m.annexFootprint > 0) {
    add({
      key: 'annex',
      category: 'frame',
      label: 'Konstrukcja wiaty',
      quantity: m.annexFootprint,
      unit: 'm²',
      unitPrice: priceList.annexFramePerM2,
    });
  }
  if (m.posts > 0) {
    add({
      key: 'posts',
      category: 'frame',
      label: 'Słupy wolnostojące',
      quantity: m.posts,
      unit: 'szt.',
      unitPrice: priceList.postEach,
    });
  }
  const wallSheet = m.wallAreaNet + m.annexCladArea;
  if (wallSheet > 0) {
    add({
      key: 'walls',
      category: 'cladding',
      label: `Ściany: ${name(catalog.claddings, config.wallCladding)}, ${name(catalog.colors, config.wallColor)}`,
      quantity: wallSheet,
      unit: 'm²',
      unitPrice:
        (priceList.wallPerM2[config.wallCladding] ?? 0) +
        priceList.finishPerM2[finishOf(config.wallColor)],
    });
  }
  if (m.slatsArea > 0) {
    add({
      key: 'slats',
      category: 'cladding',
      label: `Lamele: ${name(catalog.colors, config.wallColor)}`,
      quantity: m.slatsArea,
      unit: 'm²',
      unitPrice: priceList.slatsPerM2 + priceList.finishPerM2[finishOf(config.wallColor)],
    });
  }
  add({
    key: 'roof',
    category: 'cladding',
    label: `Dach: ${name(catalog.claddings, config.roofCladding)}, ${name(catalog.colors, config.roofColor)}`,
    quantity: m.roofArea + m.annexRoofArea,
    unit: 'm²',
    unitPrice:
      (priceList.roofPerM2[config.roofCladding] ?? 0) +
      priceList.finishPerM2[finishOf(config.roofColor)],
  });
  if (config.roof.type === 'flat') {
    add({
      key: 'parapet',
      category: 'cladding',
      label: 'Attyka z obróbką',
      quantity: m.perimeter,
      unit: 'm',
      unitPrice: priceList.parapetPerMetre,
    });
  }

  for (const o of config.openings) {
    const model = catalog.openings.find((x) => x.id === o.model);
    const smallest = model
      ? Math.min(...model.sizes.map((s) => s.width * s.height))
      : o.width * o.height;
    const extra = Math.max(0, o.width * o.height - smallest) * priceList.openingExtraPerM2;
    add({
      key: `opening:${o.id}`,
      category: 'openings',
      label: `${model?.name.pl ?? o.model} ${o.width.toFixed(2).replace('.', ',')} × ${o.height.toFixed(2).replace('.', ',')} m`,
      quantity: 1,
      unit: 'szt.',
      unitPrice: r2((priceList.openings[o.model] ?? 0) + extra),
    });
  }

  const gates = config.openings.filter((o) => o.type === 'gate').length;
  for (const id of config.addons) {
    const p = priceList.addons[id];
    if (!p) continue;
    const unitPrice = r2(
      p.fixed + p.perM2 * m.footprint + p.perMetre * m.eavesLength + p.perGate * gates,
    );
    add({
      key: `addon:${id}`,
      category: 'addons',
      label: name(catalog.addons, id),
      quantity: 1,
      unit: 'kpl.',
      unitPrice,
    });
  }

  const materials = r2(lines.reduce((s, l) => s + l.amount, 0));
  const markup = r2(materials * priceList.markup);

  const t = priceList.transport;
  const distanceKm =
    options.distanceKm ??
    (options.postalCode
      ? estimateDistanceKm(t.basePostalCode, options.postalCode, options.country)
      : null);
  let transport = 0;
  if (distanceKm !== null) {
    const billable = Math.max(0, distanceKm - t.freeKm) * (t.roundTrip ? 2 : 1);
    if (billable > 0) {
      add({
        key: 'transport',
        category: 'transport',
        label: `Transport (${distanceKm} km${t.roundTrip ? ', w obie strony' : ''}, ${t.freeKm} km gratis)`,
        quantity: billable,
        unit: 'km',
        unitPrice: t.perKm,
      });
      transport = lines[lines.length - 1]!.amount;
    }
  }

  const total = roundTo(materials + markup + transport, priceList.rounding);
  const base = materials + markup;
  return {
    currency: priceList.currency,
    lines,
    materials,
    markup,
    transport,
    distanceKm,
    total,
    min: roundTo(base * (1 - priceList.rangeSpread), priceList.rounding),
    max: roundTo(base * (1 + priceList.rangeSpread), priceList.rounding),
    bom: billOfMaterials(config, catalog),
  };
}

/** Rough bill of materials. All quantities are estimates (waste included). */
export function billOfMaterials(config: GarageConfig, catalog: Catalog): BomLine[] {
  const m = garageMetrics(config, catalog.roof);
  const reinforced = config.addons.some(
    (id) => catalog.addons.find((a) => a.id === id)?.kind === 'reinforced',
  );
  const gutters = config.addons.some(
    (id) => catalog.addons.find((a) => a.id === id)?.kind === 'gutters',
  );
  const profile =
    catalog.frameProfiles.find((p) => p.id === config.frameProfile) ?? catalog.frameProfiles[0];
  const section = profile ? `${profile.width}×${profile.height}` : reinforced ? '40×40' : '30×30';
  const spacing = reinforced ? 0.8 : 1.1;
  const slopes = config.roof.type === 'gable' ? 2 : 1;
  const slopeLen = m.roofArea / m.eavesLength;
  const posts = Math.ceil(m.perimeter / spacing) + 4;
  const avgWall = m.wallAreaGross / m.perimeter;
  const rafters = (Math.ceil(m.eavesLength / slopes / spacing) + 1) * slopes;
  const profiles =
    posts * avgWall + 2 * m.perimeter + rafters * slopeLen + 4 * slopes * (m.eavesLength / slopes);
  const openingFrames = config.openings.reduce((s, o) => s + 2 * o.height + o.width, 0);
  const trims =
    4 * config.height +
    m.eavesLength +
    (config.roof.type === 'gable'
      ? 2 * 2 * slopeLen + config.length
      : 2 * slopeLen + m.eavesLength) +
    openingFrames;
  const bom: BomLine[] = [
    {
      key: 'profiles',
      label: `Profile stalowe ${section}`,
      quantity: r2(profiles * 1.05),
      unit: 'm',
      estimate: true,
    },
    {
      key: 'wall-sheet',
      label: 'Blacha ścian',
      quantity: r2((m.wallAreaNet + m.annexCladArea) * 1.08),
      unit: 'm²',
      estimate: true,
    },
    {
      key: 'roof-sheet',
      label: 'Blacha dachu',
      quantity: r2((m.roofArea + m.annexRoofArea) * 1.1),
      unit: 'm²',
      estimate: true,
    },
    { key: 'trims', label: 'Obróbki i narożniki', quantity: r2(trims), unit: 'm', estimate: true },
  ];
  if (m.slatsArea > 0) {
    bom.push({
      key: 'slats',
      label: 'Lamele 120 mm (szczelina 60 mm)',
      quantity: r2((m.slatsArea / 0.18) * 1.05),
      unit: 'm',
      estimate: true,
    });
  }
  if (m.posts > 0) {
    bom.push({
      key: 'posts',
      label: 'Słupy 80×80',
      quantity: m.posts,
      unit: 'szt.',
      estimate: true,
    });
  }
  if (gutters) {
    bom.push({
      key: 'gutters',
      label: 'Rynny',
      quantity: r2(m.eavesLength),
      unit: 'm',
      estimate: true,
    });
    bom.push({
      key: 'downpipes',
      label: 'Rury spustowe',
      quantity: r2(2 * slopes * config.height),
      unit: 'm',
      estimate: true,
    });
  }
  return bom;
}

export interface Adjustments {
  /** Manual correction added to the total (may be negative). */
  correction?: number;
  /** Discount in percent (0–100) applied after the correction. */
  discountPct?: number;
}

/** Final price after the producer's manual correction and discount. */
export function applyAdjustments(result: PriceResult, adj: Adjustments, rounding = 10): number {
  const corrected = result.total + (adj.correction ?? 0);
  const pct = Math.min(100, Math.max(0, adj.discountPct ?? 0));
  return Math.max(0, roundTo(corrected * (1 - pct / 100), rounding));
}

/** Public "from–to" range (no transport). Used only when the tenant enables ranges. */
export function publicRange(
  config: GarageConfig,
  priceList: PriceList,
  catalog: Catalog,
): { min: number; max: number; currency: PriceList['currency'] } {
  const r = price(config, priceList, catalog);
  return { min: r.min, max: r.max, currency: r.currency };
}
