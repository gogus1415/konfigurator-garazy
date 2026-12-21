import { describe, expect, it } from 'vitest';
import demo from './tenants/demo.json' with { type: 'json' };
import demoPrices from './tenants/demo-prices.json' with { type: 'json' };
import {
  accentForText,
  contrastRatio,
  decodeConfig,
  encodeConfig,
  garageMetrics,
  hasBlockingIssues,
  messages,
  placeOpening,
  priceListSchema,
  publicTenantSchema,
  reflowOpenings,
  roofHeightAt,
  roofPitchDeg,
  roofRise,
  t,
  validateConfig,
  wallTopAt,
  type GarageConfig,
} from './index.js';

const tenant = publicTenantSchema.parse(demo);
const { catalog } = tenant;
const base: GarageConfig = tenant.defaults;

describe('demo tenant', () => {
  it('passes schema validation', () => {
    expect(tenant.slug).toBe('demo');
    expect(priceListSchema.parse(demoPrices).currency).toBe('PLN');
  });

  it('default configuration is valid', () => {
    expect(validateConfig(base, catalog, 'pl')).toEqual([]);
  });

  it('every preset is valid and survives the URL code', () => {
    expect(catalog.presets.length).toBeGreaterThanOrEqual(8);
    for (const p of catalog.presets) {
      const issues = validateConfig(p.config, catalog, 'pl').filter((i) => i.severity !== 'info');
      expect({ id: p.id, issues }).toEqual({ id: p.id, issues: [] });
      expect(p.config.product).toBe(p.product);
      expect(decodeConfig(encodeConfig(p.config))).toEqual(p.config);
    }
    const products = new Set(catalog.presets.map((p) => p.product));
    expect([...products].sort()).toEqual(['carport', 'garage', 'kennel', 'shelter']);
  });

  it('has every required colour', () => {
    const codes = catalog.colors.map((c) => c.code).filter(Boolean);
    for (const ral of ['9010', '9006', '7016', '8017', '8019', '3011', '6005', '5010']) {
      expect(codes).toContain(`RAL ${ral}`);
    }
    expect(catalog.colors.filter((c) => c.finish === 'wood')).toHaveLength(2);
  });

  it('theme meets WCAG AA for text and accent button', () => {
    const th = tenant.theme;
    expect(contrastRatio(th.text, th.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(th.textMuted, th.background)).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(th.accentContrast, accentForText(th.accent, th.accentContrast)),
    ).toBeGreaterThanOrEqual(4.5);
    // The visible accent stays the tenant's colour, only slightly darkened if needed.
    expect(accentForText('#1E2226', '#FFFFFF')).toBe('#1E2226');
  });
});

describe('i18n', () => {
  it('German has every key and no empty strings', () => {
    for (const k of Object.keys(messages.pl)) {
      expect(messages.de[k as keyof typeof messages.de]).toBeTruthy();
    }
  });
  it('interpolates params', () => {
    expect(t('pl', 'nav.stepOf', { n: 2, total: 6 })).toBe('Krok 2 z 6');
  });
});

describe('geometry', () => {
  it('gable rise follows pitch and is clamped', () => {
    const c = { ...base, width: 4 };
    expect(roofRise(c, catalog.roof)).toBeCloseTo(2 * Math.tan((15 * Math.PI) / 180), 6);
    expect(roofRise({ ...base, width: 12 }, catalog.roof)).toBeCloseTo(1.3, 6);
    expect(roofRise({ ...base, width: 2 }, catalog.roof)).toBeCloseTo(0.268, 3);
    expect(roofPitchDeg(c, catalog.roof)).toBeCloseTo(15, 6);
  });

  it('gable roof peaks at the centre', () => {
    const rise = roofRise(base, catalog.roof);
    expect(roofHeightAt(base, catalog.roof, 0, 0)).toBeCloseTo(base.height + rise);
    expect(roofHeightAt(base, catalog.roof, base.width / 2, 0)).toBeCloseTo(base.height);
  });

  it('mono roof drains in the chosen direction', () => {
    const c: GarageConfig = { ...base, roof: { type: 'mono', slope: 'back' } };
    const rise = roofRise(c, catalog.roof);
    expect(wallTopAt(c, catalog.roof, 'front', 0)).toBeCloseTo(c.height + rise);
    expect(wallTopAt(c, catalog.roof, 'back', 0)).toBeCloseTo(c.height);
    const l: GarageConfig = { ...base, roof: { type: 'mono', slope: 'left' } };
    expect(wallTopAt(l, catalog.roof, 'left', 0)).toBeCloseTo(l.height);
    expect(wallTopAt(l, catalog.roof, 'right', 0)).toBeGreaterThan(l.height);
  });

  it('computes metrics', () => {
    const m = garageMetrics(base, catalog.roof);
    expect(m.footprint).toBeCloseTo(3.5 * 5.5);
    expect(m.perimeter).toBeCloseTo(18);
    expect(m.roofArea).toBeGreaterThan(m.footprint);
    expect(m.wallAreaNet).toBeCloseTo(m.wallAreaGross - 3.0 * 2.0 - 0.9 * 1.9);
  });
});

describe('validation', () => {
  it('reports range errors in human language', () => {
    const issues = validateConfig({ ...base, width: 20 }, catalog, 'pl');
    expect(issues.some((i) => i.code === 'range.width')).toBe(true);
    expect(issues[0]!.message).toContain('Szerokość');
  });

  it('sectional gate needs wall height 2.4 m', () => {
    const c: GarageConfig = {
      ...base,
      openings: [
        {
          id: 'o1',
          type: 'gate',
          model: 'brama-segmentowa',
          wall: 'front',
          x: 0,
          width: 3,
          height: 2.125,
        },
      ],
    };
    const issues = validateConfig(c, catalog, 'pl');
    const rule = issues.find((i) => i.code === 'rule.minWallHeightForGate.sectional');
    expect(rule?.message).toMatch(/2,40 m/);
    expect(validateConfig({ ...c, height: 2.4 }, catalog, 'pl')).toEqual([]);
  });

  it('detects too high, too wide, corner and overlap problems', () => {
    const tooHigh = validateConfig({ ...base, height: 2.0 }, catalog, 'pl');
    expect(tooHigh.find((i) => i.code === 'opening.tooHigh')?.message).toContain('2,03 m');
    const narrow = validateConfig({ ...base, width: 3 }, catalog, 'pl');
    expect(narrow.some((i) => i.code === 'opening.tooWide')).toBe(true);
    const corner = validateConfig(
      { ...base, openings: [{ ...base.openings[0]!, width: 2.5, x: 0.4 }] },
      catalog,
      'pl',
    );
    expect(corner.some((i) => i.code === 'opening.corner')).toBe(true);
    const overlap = validateConfig(
      {
        ...base,
        openings: [
          { id: 'a', type: 'door', model: 'drzwi', wall: 'left', x: 0, width: 0.9, height: 1.9 },
          { id: 'b', type: 'door', model: 'drzwi', wall: 'left', x: 0.5, width: 0.9, height: 1.9 },
        ],
      },
      catalog,
      'pl',
    );
    expect(overlap.some((i) => i.code === 'opening.overlap')).toBe(true);
  });

  it('window above a door on the same wall is not an overlap', () => {
    const c: GarageConfig = {
      ...base,
      height: 3,
      openings: [
        { id: 'a', type: 'door', model: 'drzwi', wall: 'left', x: 0, width: 0.9, height: 1.9 },
      ],
    };
    // A window at sill 1.1 overlaps vertically with a 1.9 m door, so it must be pushed aside.
    const x = placeOpening(c, catalog, { wall: 'left', width: 0.8, height: 0.6, sill: 1.1 }, 0);
    expect(x).not.toBeNull();
    expect(Math.abs(x!)).toBeGreaterThanOrEqual(0.45 + 0.4 + 0.2 - 1e-9);
  });

  it('gate motor needs a compatible gate', () => {
    const c: GarageConfig = {
      ...base,
      addons: ['automat'],
      openings: [{ ...base.openings[0]!, model: 'brama-dwuskrzydlowa' }],
    };
    expect(hasBlockingIssues(validateConfig(c, catalog, 'pl'))).toBe(true);
    expect(validateConfig({ ...base, addons: ['automat'] }, catalog, 'pl')).toEqual([]);
  });

  it('area notice is informational, not blocking', () => {
    const big: GarageConfig = { ...base, width: 6, length: 7 };
    const issues = validateConfig(big, catalog, 'de');
    expect(issues.find((i) => i.code === 'rule.areaNotice')?.severity).toBe('info');
    expect(hasBlockingIssues(issues)).toBe(false);
  });

  it('flags unknown options and too many gates', () => {
    const gate = base.openings[0]!;
    const c: GarageConfig = {
      ...base,
      width: 12,
      wallColor: 'nope',
      addons: ['xyz'],
      openings: [
        { ...gate, id: 'a', model: 'brama-dwuskrzydlowa', width: 2.5, x: -4.5 },
        { ...gate, id: 'b', model: 'brama-dwuskrzydlowa', width: 2.5, x: -1.5 },
        { ...gate, id: 'c', model: 'brama-dwuskrzydlowa', width: 2.5, x: 1.5 },
        { ...gate, id: 'd', model: 'brama-dwuskrzydlowa', width: 2.5, x: 4.5 },
        { ...gate, id: 'e', model: 'brama-dwuskrzydlowa', wall: 'back', width: 2.5, x: 0 },
        { ...gate, id: 'f', model: 'missing', wall: 'back', width: 2.5, x: 4 },
      ],
    };
    const codes = validateConfig(c, catalog, 'pl').map((i) => i.code);
    expect(codes).toContain('unknown.wallColor');
    expect(codes).toContain('unknown.addon');
    expect(codes).toContain('unknown.opening');
    expect(codes).toContain('openings.tooManyGates');
  });
});

describe('placement', () => {
  it('clamps to corners and avoids collisions', () => {
    const q = { wall: 'front' as const, width: 0.9, height: 1.9, sill: 0 };
    const c: GarageConfig = { ...base, width: 6 };
    // Gate of 3 m at the centre occupies [-1.5, 1.5]; door must sit outside + gap.
    const right = placeOpening(c, catalog, q, 0.4);
    expect(right).toBeCloseTo(1.5 + 0.2 + 0.45);
    const left = placeOpening(c, catalog, q, -0.3);
    expect(left).toBeCloseTo(-2.15);
    const edge = placeOpening(c, catalog, q, 10);
    expect(edge).toBeCloseTo(3 - 0.2 - 0.45);
  });

  it('returns null when there is no room', () => {
    const q = { wall: 'front' as const, width: 0.9, height: 1.9, sill: 0 };
    expect(placeOpening(base, catalog, q, 0)).toBeNull();
  });

  it('reflows openings after shrinking a wall', () => {
    const c: GarageConfig = { ...base, length: 3.5 };
    const r = reflowOpenings(c, catalog);
    const door = r.openings.find((o) => o.id === 'o2')!;
    expect(Math.abs(door.x) + door.width / 2).toBeLessThanOrEqual(3.5 / 2 - 0.2 + 1e-9);
    // A gate wider than the wall is kept (clamped) so validation can explain it.
    const tiny = reflowOpenings({ ...base, width: 2 }, catalog);
    expect(tiny.openings).toHaveLength(2);
  });
});

describe('codec', () => {
  it('round-trips a configuration', () => {
    const code = encodeConfig(base);
    expect(code.length).toBeLessThan(400);
    expect(code).toMatch(/^1[A-Za-z0-9_-]+$/);
    const decoded = decodeConfig(code)!;
    expect(decoded.width).toBe(base.width);
    expect(decoded.openings[1]!.x).toBeCloseTo(1.4);
    expect(encodeConfig(decoded)).toBe(code);
  });

  it('rejects garbage', () => {
    expect(decodeConfig('')).toBeNull();
    expect(decodeConfig('2abc')).toBeNull();
    expect(decodeConfig('1@@@')).toBeNull();
    expect(decodeConfig('1' + btoa('[1,2]'))).toBeNull();
  });
});
