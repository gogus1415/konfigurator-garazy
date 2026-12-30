import { describe, expect, it } from 'vitest';
import demo from '@garage/shared/tenants/demo.json' with { type: 'json' };
import demoPrices from '@garage/shared/tenants/demo-prices.json' with { type: 'json' };
import {
  garageMetrics,
  priceListSchema,
  publicTenantSchema,
  type GarageConfig,
  type PriceList,
} from '@garage/shared';
import {
  applyAdjustments,
  billOfMaterials,
  estimateDistanceKm,
  locate,
  price,
  publicRange,
  ROAD_FACTOR,
} from './index.js';

const tenant = publicTenantSchema.parse(demo);
const { catalog } = tenant;
const base = tenant.defaults;
const pl = priceListSchema.parse(demoPrices);

const preset = (id: string): GarageConfig => catalog.presets.find((p) => p.id === id)!.config;

describe('price of other product types', () => {
  const keys = (c: GarageConfig) => price(c, pl, catalog).lines.map((l) => l.key);

  it('carport: posts instead of wall sheets', () => {
    const c = preset('wiata-wolnostojaca');
    expect(keys(c)).toEqual(['frame', 'posts', 'roof', 'addon:rynny']);
    const r = price(c, pl, catalog);
    expect(r.lines.find((l) => l.key === 'posts')!.quantity).toBe(
      garageMetrics(c, catalog.roof).posts,
    );
    expect(r.bom.find((b) => b.key === 'posts')!.quantity).toBeGreaterThan(0);
    expect(r.total).toBeLessThan(price(base, pl, catalog).total);
  });

  it('carport at a house: fewer posts than free-standing', () => {
    const free = garageMetrics(preset('wiata-wolnostojaca'), catalog.roof).posts;
    const attached = garageMetrics(preset('wiata-przy-domu'), catalog.roof).posts;
    expect(attached).toBeLessThan(free);
  });

  it('kennel: slats priced per m² with the colour finish', () => {
    const c = preset('kojec');
    const r = price(c, pl, catalog);
    const slats = r.lines.find((l) => l.key === 'slats')!;
    expect(slats.unitPrice).toBe(85 + 9);
    expect(slats.quantity).toBeCloseTo(garageMetrics(c, catalog.roof).slatsArea, 2);
    expect(r.bom.find((b) => b.key === 'slats')!.quantity).toBeGreaterThan(0);
    expect(keys(c)).toContain('addon:podloga');
  });

  it('garage with a side canopy: canopy frame and the longer roof', () => {
    const c = preset('garaz-wiatka');
    const r = price(c, pl, catalog);
    const m = garageMetrics(c, catalog.roof);
    expect(r.lines.find((l) => l.key === 'annex')!.quantity).toBe(m.annexFootprint);
    expect(r.lines.find((l) => l.key === 'roof')!.quantity).toBeCloseTo(
      m.roofArea + m.annexRoofArea,
      2,
    );
    const without = price({ ...c, annex: null }, pl, catalog);
    expect(r.total).toBeGreaterThan(without.total);
  });

  it('charges for the steel section and corner recesses only when chosen', () => {
    const c = preset('ocieplany-wneka');
    const r = price(c, pl, catalog);
    expect(r.lines.find((l) => l.key === 'frame-profile')).toMatchObject({
      label: 'Profil konstrukcji 40×40 mm',
      quantity: c.width * c.length,
      unitPrice: 26,
    });
    expect(r.lines.find((l) => l.key === 'recesses')).toMatchObject({ quantity: 1, amount: 350 });
    expect(keys(base)).not.toContain('frame-profile');
    expect(keys(base)).not.toContain('recesses');
    // A price list written before sections existed charges nothing for them.
    const older = price(c, { ...pl, frameProfilePerM2: {} }, catalog);
    expect(older.lines.some((l) => l.key === 'frame-profile')).toBe(false);
    // Nor does a catalog without sections.
    const plain = price(c, pl, { ...catalog, frameProfiles: [] });
    expect(plain.lines.some((l) => l.key === 'frame-profile')).toBe(false);
  });

  it('flat roof: parapet along the perimeter', () => {
    const c = preset('modern-plaski');
    const line = price(c, pl, catalog).lines.find((l) => l.key === 'parapet')!;
    expect(line.quantity).toBe(2 * (c.width + c.length));
    expect(line.unitPrice).toBe(70);
  });
});

describe('price', () => {
  it('is deterministic and itemised', () => {
    const a = price(base, pl, catalog);
    const b = price(base, pl, catalog);
    expect(a).toEqual(b);
    expect(a.lines.map((l) => l.key)).toEqual([
      'frame',
      'walls',
      'roof',
      'opening:o1',
      'opening:o2',
      'addon:rynny',
    ]);
    expect(a.currency).toBe('PLN');
  });

  it('computes each line from metrics and price list', () => {
    const r = price(base, pl, catalog);
    const m = garageMetrics(base, catalog.roof);
    const line = (k: string) => r.lines.find((l) => l.key === k)!;
    expect(line('frame').amount).toBeCloseTo(m.footprint * 95, 1);
    // Wood finish surcharge on walls, solid on roof.
    expect(line('walls').unitPrice).toBe(58 + 26);
    expect(line('roof').unitPrice).toBe(62 + 9);
    // 3.0 × 2.0 gate is 1 m² larger than the smallest (2.5 × 2.0).
    expect(line('opening:o1').unitPrice).toBeCloseTo(1450 + 180, 2);
    expect(line('opening:o2').unitPrice).toBe(690);
    expect(line('addon:rynny').unitPrice).toBeCloseTo(120 + 68 * m.eavesLength, 2);
    const sum = r.lines.reduce((s, l) => s + l.amount, 0);
    expect(r.materials).toBeCloseTo(sum, 1);
    expect(r.markup).toBeCloseTo(r.materials * 0.18, 1);
    expect(r.total % 10).toBe(0);
    expect(r.min).toBeLessThan(r.total);
    expect(r.max).toBeGreaterThan(r.total);
    expect(r.transport).toBe(0);
    expect(r.distanceKm).toBeNull();
  });

  it('adds transport above the free distance, round trip', () => {
    const r = price(base, pl, catalog, { distanceKm: 80 });
    const t = r.lines.find((l) => l.key === 'transport')!;
    expect(t.quantity).toBe((80 - 30) * 2);
    expect(t.amount).toBeCloseTo(100 * 3.2, 2);
    expect(t.label).toContain('w obie strony');
    expect(r.total).toBe(Math.round((r.materials + r.markup + 320) / 10) * 10);

    const oneWay: PriceList = { ...pl, transport: { ...pl.transport, roundTrip: false } };
    const r2 = price(base, oneWay, catalog, { distanceKm: 80 });
    expect(r2.lines.find((l) => l.key === 'transport')!.quantity).toBe(50);
    expect(r2.lines.find((l) => l.key === 'transport')!.label).not.toContain('obie');
  });

  it('no transport line within the free radius', () => {
    const r = price(base, pl, catalog, { distanceKm: 10 });
    expect(r.lines.some((l) => l.key === 'transport')).toBe(false);
    expect(r.distanceKm).toBe(10);
  });

  it('estimates distance from the customer postal code', () => {
    const r = price(base, pl, catalog, { postalCode: '30-001' });
    expect(r.distanceKm).toBeGreaterThan(40);
    expect(r.distanceKm).toBeLessThan(90);
    expect(r.transport).toBeGreaterThan(0);
    expect(price(base, pl, catalog, { postalCode: 'xx' }).distanceKm).toBeNull();
  });

  it('tolerates missing price-list entries and unknown catalog ids', () => {
    const sparse: PriceList = {
      ...pl,
      wallPerM2: {},
      roofPerM2: {},
      openings: {},
      addons: {},
    };
    const c: GarageConfig = {
      ...base,
      wallColor: 'unknown',
      openings: [
        { id: 'x', type: 'door', model: 'nieznany', wall: 'left', x: 0, width: 1, height: 2 },
      ],
      addons: ['rynny'],
    };
    const r = price(c, sparse, catalog);
    expect(r.lines.find((l) => l.key === 'walls')!.unitPrice).toBe(pl.finishPerM2.solid);
    expect(r.lines.find((l) => l.key === 'opening:x')!.label).toContain('nieznany');
    expect(r.lines.find((l) => l.key === 'opening:x')!.unitPrice).toBe(0);
    expect(r.lines.some((l) => l.key === 'addon:rynny')).toBe(false);
    const named = price({ ...c, wallCladding: 'zzz' }, sparse, catalog);
    expect(named.lines.find((l) => l.key === 'walls')!.label).toContain('zzz');
  });

  it('gate motor is priced per gate', () => {
    const r = price({ ...base, addons: ['automat'] }, pl, catalog);
    expect(r.lines.find((l) => l.key === 'addon:automat')!.unitPrice).toBe(1650);
  });

  it('bigger garages cost more', () => {
    const small = price(base, pl, catalog).total;
    const big = price({ ...base, width: 6, length: 8 }, pl, catalog).total;
    expect(big).toBeGreaterThan(small);
  });
});

describe('bill of materials', () => {
  it('flags everything as an estimate', () => {
    const bom = billOfMaterials(base, catalog);
    expect(bom.every((b) => b.estimate)).toBe(true);
    expect(bom.map((b) => b.key)).toEqual([
      'profiles',
      'wall-sheet',
      'roof-sheet',
      'trims',
      'gutters',
      'downpipes',
    ]);
    expect(bom.find((b) => b.key === 'profiles')!.label).toContain('30×30');
  });

  it('handles mono roof and reinforced frame without gutters', () => {
    const c: GarageConfig = {
      ...base,
      roof: { type: 'mono', slope: 'back' },
      addons: ['wzmocniona'],
    };
    const bom = billOfMaterials(c, catalog);
    // Without sections in the catalog the reinforced frame means a thicker one.
    const old = { ...catalog, frameProfiles: [] };
    expect(billOfMaterials(c, old)[0]!.label).toContain('40×40');
    expect(billOfMaterials(base, old)[0]!.label).toContain('30×30');
    expect(billOfMaterials({ ...c, frameProfile: '40x60' }, catalog)[0]!.label).toContain('40×60');
    expect(bom.some((b) => b.key === 'gutters')).toBe(false);
    const plain = billOfMaterials({ ...c, addons: [] }, catalog);
    expect(bom[0]!.quantity).toBeGreaterThan(plain[0]!.quantity);
    expect(billOfMaterials({ ...c, addons: ['nieznany'] }, catalog)).toHaveLength(4);
  });
});

describe('adjustments and public range', () => {
  const r = price(base, pl, catalog);
  it('applies correction then discount, clamped', () => {
    expect(applyAdjustments(r, {})).toBe(r.total);
    expect(applyAdjustments(r, { correction: 500 })).toBe(r.total + 500);
    expect(applyAdjustments(r, { discountPct: 10 })).toBe(Math.round((r.total * 0.9) / 10) * 10);
    expect(applyAdjustments(r, { discountPct: 150 })).toBe(0);
    expect(applyAdjustments(r, { discountPct: -5 })).toBe(r.total);
    expect(applyAdjustments(r, { correction: -1e9 })).toBe(0);
    expect(applyAdjustments(r, { correction: 3 }, 1)).toBe(r.total + 3);
  });

  it('public range excludes transport', () => {
    const range = publicRange(base, pl, catalog);
    expect(range).toEqual({ min: r.min, max: r.max, currency: 'PLN' });
  });
});

describe('distance', () => {
  it('recognises Polish and German postal codes', () => {
    expect(locate('34-600', true)).toEqual([49.68, 20.42]);
    expect(locate('30001', true)).toEqual([50.06, 19.94]);
    expect(locate('10115', false)).toEqual([52.52, 13.4]);
    expect(locate('79-000', true)).toBeNull();
    expect(locate('abc', true)).toBeNull();
  });

  it('estimates road distance', () => {
    expect(estimateDistanceKm('34-600', '34-600')).toBe(0);
    const krakow = estimateDistanceKm('34-600', '31-100')!;
    expect(krakow).toBeGreaterThan(50);
    expect(krakow).toBeLessThan(80);
    expect(ROAD_FACTOR).toBeGreaterThan(1);
    expect(estimateDistanceKm('34-600', '79-111')).toBeNull();
    // German customer of a Polish producer.
    expect(estimateDistanceKm('34-600', '01067', 'DE')).toBeGreaterThan(400);
    expect(estimateDistanceKm('34-600', '01067', 'PL')).toBeGreaterThan(250);
  });
});
