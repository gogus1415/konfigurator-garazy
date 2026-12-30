import { describe, expect, it } from 'vitest';
import demo from './tenants/demo.json';
import {
  annexesOf,
  annexRect,
  drawnWalls,
  elevation,
  garageMetrics,
  planView,
  publicTenantSchema,
  quoteSettingsSchema,
  quoteTotals,
  withFinalPrice,
  type QuoteLine,
} from './index.js';

const { catalog, defaults } = publicTenantSchema.parse(demo);
const line = (unitPrice: number, quantity = 1): QuoteLine => ({
  id: String(unitPrice),
  name: 'x',
  description: '',
  quantity,
  unit: 'szt.',
  unitPrice,
});
const q = {
  lines: [line(10000), line(600)],
  discount: { kind: 'percent' as const, value: 5 },
  pricesInclVat: true,
  vatRate: 23,
  depositPct: 30,
};

describe('quoteTotals', () => {
  it('splits VAT out of gross prices', () => {
    expect(quoteTotals(q)).toEqual({
      lines: [10000, 600],
      subtotal: 10600,
      discount: 530,
      net: 8186.99,
      vat: 1883.01,
      gross: 10070,
      deposit: 3021,
    });
  });
  it('adds VAT to net prices and skips it for exempt sellers', () => {
    const net = quoteTotals({ ...q, pricesInclVat: false });
    expect([net.net, net.vat, net.gross]).toEqual([10070, 2316.1, 12386.1]);
    const exempt = quoteTotals({ ...q, vatRate: null });
    expect([exempt.net, exempt.vat, exempt.gross]).toEqual([10070, 0, 10070]);
  });
  it('never goes below zero and rounds halves up', () => {
    const r = quoteTotals({ ...q, discount: { kind: 'amount', value: 99999 } });
    expect(r.gross).toBe(0);
    expect(quoteTotals({ ...q, lines: [line(1.005)] }).lines).toEqual([1.01]);
  });
});

describe('withFinalPrice', () => {
  it('turns a lower price into a discount', () => {
    const r = withFinalPrice(q, 10000)!;
    expect(r.discount).toEqual({ kind: 'amount', value: 600 });
    expect(quoteTotals(r).gross).toBe(10000);
  });
  it('raises the first single line for a higher price', () => {
    const r = withFinalPrice(q, 11000)!;
    expect(r.lines[0]!.unitPrice).toBe(10400);
    expect(quoteTotals(r).gross).toBe(11000);
  });
  it('gives up when no line can be raised', () => {
    expect(withFinalPrice({ ...q, lines: [line(10, 3)] }, 100)).toBeNull();
  });
});

it('empty settings are complete', () => {
  const s = quoteSettingsSchema.parse({});
  expect(s.company.name).toBe('');
  expect(s.sections.drawing).toBe(true);
  expect(s.items.map((i) => i.name)).toEqual(['Transport', 'Montaż']);
});

describe('drawings', () => {
  const span = (d: { from: number; to: number }) => d.to - d.from;

  it.each(catalog.presets.map((p) => [p.id, p.config] as const))(
    '%s: every view is finite and dimensioned like the configuration',
    (_id, config) => {
      for (const wall of drawnWalls(config)) {
        const d = elevation(config, catalog, wall);
        const all = d.shapes.flatMap((s) => (s.kind === 'poly' ? s.points : [s.from, s.to])).flat();
        expect(all.every(Number.isFinite)).toBe(true);
        const len = wall === 'front' || wall === 'back' ? config.width : config.length;
        expect(d.dims.some((x) => x.axis === 'h' && Math.abs(span(x) - len) < 1e-9)).toBe(true);
        expect(d.dims.some((x) => x.axis === 'v' && x.to === config.height)).toBe(true);
        // The chain of offsets and openings covers the whole wall.
        const chain = d.dims.filter((x) => x.axis === 'h' && x.level === 1);
        if (config.openings.some((o) => o.wall === wall))
          expect(chain.reduce((s, x) => s + span(x), 0)).toBeCloseTo(len, 1);
      }
      const plan = planView(config);
      expect(plan.dims.filter((x) => x.axis === 'v').map(span)).toEqual([config.length]);
    },
  );

  it('shows the ridge height and mirrors the back view', () => {
    const front = elevation(defaults, catalog, 'front');
    const ridge = Math.max(...front.dims.filter((d) => d.axis === 'v').map((d) => d.to));
    expect(ridge).toBeCloseTo(garageMetrics(defaults, catalog.roof).ridgeHeight, 6);
    const withCanopy = catalog.presets.find((p) => p.id === 'garaz-wiatka')!.config;
    const outer = annexRect(withCanopy, annexesOf(withCanopy)[0]!).maxX;
    const f = elevation(withCanopy, catalog, 'front').bounds;
    const b = elevation(withCanopy, catalog, 'back').bounds;
    expect(outer < 0 ? f.minX : f.maxX).toBeCloseTo(outer, 6);
    expect(outer < 0 ? b.maxX : b.minX).toBeCloseTo(-outer, 6);
  });
});
