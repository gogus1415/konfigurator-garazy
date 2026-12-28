import { describe, expect, it } from 'vitest';
import { priceListSchema, publicTenantSchema, quoteTotals } from '@garage/shared';
import demo from '@garage/shared/tenants/demo.json';
import demoPrices from '@garage/shared/tenants/demo-prices.json';
import { applyAdjustments, price, quoteLinesFromPrice } from './index.js';

const { catalog, defaults } = publicTenantSchema.parse(demo);
const pl = priceListSchema.parse(demoPrices);
const result = price(defaults, pl, catalog, { distanceKm: 120 });
const sum = (r: ReturnType<typeof quoteLinesFromPrice>) =>
  quoteTotals({ ...r, pricesInclVat: true, vatRate: 23, depositPct: 0 }).gross;

describe('quoteLinesFromPrice', () => {
  it('gives one line for the building and one for transport, adding up to the total', () => {
    const r = quoteLinesFromPrice(defaults, catalog, result, { lang: 'pl', detailed: false });
    expect(r.lines.map((l) => l.name)).toEqual(['Garaż 3,50 × 5,50 m', 'Transport']);
    expect(r.lines[0]!.description).toContain('Brama uchylna');
    expect(sum(r)).toBe(result.total);
  });

  it('lists gates and extras separately with the margin included', () => {
    const r = quoteLinesFromPrice(defaults, catalog, result, { lang: 'pl', detailed: true });
    expect(r.lines).toHaveLength(2 + defaults.openings.length + defaults.addons.length);
    expect(r.lines[0]!.description).not.toContain('Brama uchylna');
    expect(r.lines[1]!.unitPrice).toBeGreaterThan(
      result.lines.find((l) => l.key === 'opening:o1')!.amount,
    );
    expect(sum(r)).toBe(result.total);
  });

  it('matches the corrected and discounted price from the inquiry', () => {
    const adj = { correction: 400, discountPct: 3 };
    const final = applyAdjustments(result, adj, pl.rounding);
    const r = quoteLinesFromPrice(defaults, catalog, result, {
      lang: 'pl',
      detailed: true,
      correction: adj.correction,
      final,
    });
    expect(r.discount.value).toBe(result.total + 400 - final);
    expect(sum(r)).toBe(final);
  });

  it('does not mention wall sheets for an open carport', () => {
    const carport = catalog.presets.find((p) => p.id === 'wiata-wolnostojaca')!.config;
    const r = quoteLinesFromPrice(carport, catalog, null, { lang: 'pl', detailed: false });
    expect(r.lines[0]!.name).toMatch(/^Wiata /);
    expect(r.lines[0]!.description).not.toContain('Ściany');
  });

  it('falls back to one line when a correction eats up the building price', () => {
    const r = quoteLinesFromPrice(defaults, catalog, result, {
      lang: 'pl',
      detailed: true,
      correction: -result.total + 100,
    });
    expect(r.lines).toHaveLength(2);
    expect(sum(r)).toBe(100);
  });

  it('works without a price list, in German and with ids missing from the catalog', () => {
    const config = {
      ...defaults,
      openings: [{ ...defaults.openings[0]!, model: 'usuniety-model' }],
      addons: ['usuniety-dodatek'],
    };
    const r = quoteLinesFromPrice(config, catalog, null, { lang: 'de', detailed: false });
    expect(r.lines.map((l) => l.name)).toEqual(['Garage 3,50 × 5,50 m', 'Lieferung']);
    expect(r.lines[0]!.description).toContain('usuniety-model 3,00 × 2,00 m, usuniety-dodatek');
    expect(sum(r)).toBe(0);
  });
});
