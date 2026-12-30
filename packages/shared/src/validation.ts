import {
  annexClearance,
  annexesOf,
  garageMetrics,
  minWallTop,
  recessesOf,
  recessLimits,
  wallLength,
  wallSegments,
} from './geometry.js';
import { formatNumber, loc, t, type MessageKey } from './i18n.js';
import type { Catalog, GarageConfig, Lang, Opening, Wall } from './schemas.js';

export type IssueSeverity = 'error' | 'warning' | 'info';

export interface Issue {
  code: string;
  severity: IssueSeverity;
  message: string;
  openingId?: string;
}

const EPS = 1e-6;
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Human label of an opening, e.g. "Brama 1", "Okno 2". */
export function openingLabel(config: GarageConfig, opening: Opening, lang: Lang): string {
  const sameType = config.openings.filter((o) => o.type === opening.type);
  const index = sameType.findIndex((o) => o.id === opening.id) + 1;
  const key: MessageKey = `openings.${opening.type}`;
  return `${t(lang, key)} ${index}`;
}

export function gateKindOf(catalog: Catalog, opening: Opening) {
  return catalog.openings.find((m) => m.id === opening.model)?.gateKind;
}

/**
 * Validate a configuration against catalog ranges, placement constraints and
 * tenant rules. Messages are localized and written for end customers.
 */
/** Whether an opening of this type can be placed on a wall (not on the house, open walls; only doors in slats). */
export function wallAccepts(
  config: Pick<GarageConfig, 'walls' | 'house'>,
  wall: Wall,
  type: Opening['type'],
): boolean {
  if (config.house === wall) return false;
  const infill = config.walls[wall];
  if (infill === 'open') return false;
  if (infill === 'slats') return type === 'door';
  return true;
}

export function validateConfig(config: GarageConfig, catalog: Catalog, lang: Lang): Issue[] {
  const issues: Issue[] = [];
  const { dimensions, openingLimits: lim } = catalog;

  const ranges = [
    ['width', 'dim.width'],
    ['length', 'dim.length'],
    ['height', 'dim.height'],
  ] as const;
  for (const [field, labelKey] of ranges) {
    const r = dimensions[field];
    const v = config[field];
    if (v < r.min - EPS || v > r.max + EPS) {
      issues.push({
        code: `range.${field}`,
        severity: 'error',
        message: t(lang, 'issue.range', {
          field: t(lang, labelKey),
          min: formatNumber(lang, r.min),
          max: formatNumber(lang, r.max),
        }),
      });
    }
  }

  const known = (list: { id: string }[], value: string, code: string) => {
    if (!list.some((x) => x.id === value)) {
      issues.push({
        code,
        severity: 'error',
        message: t(lang, 'issue.unknownOption', { value }),
      });
    }
  };
  known(
    catalog.claddings.filter((c) => c.surface === 'wall'),
    config.wallCladding,
    'unknown.wallCladding',
  );
  known(
    catalog.claddings.filter((c) => c.surface === 'roof'),
    config.roofCladding,
    'unknown.roofCladding',
  );
  known(catalog.colors, config.wallColor, 'unknown.wallColor');
  known(catalog.colors, config.roofColor, 'unknown.roofColor');
  known(catalog.colors, config.trimColor, 'unknown.trimColor');
  if (config.openingColor) known(catalog.colors, config.openingColor, 'unknown.openingColor');
  if (config.slatColor) known(catalog.colors, config.slatColor, 'unknown.slatColor');
  for (const a of config.addons) known(catalog.addons, a, 'unknown.addon');
  if (config.frameProfile)
    known(catalog.frameProfiles, config.frameProfile, 'unknown.frameProfile');

  const gates = config.openings.filter((o) => o.type === 'gate');
  if (gates.length > lim.maxGates) {
    issues.push({
      code: 'openings.tooManyGates',
      severity: 'error',
      message: t(lang, 'issue.tooManyGates', { max: lim.maxGates }),
    });
  }

  for (const o of config.openings) {
    const model = catalog.openings.find((m) => m.id === o.model);
    const label = openingLabel(config, o, lang);
    const wallName = t(lang, `wall.${o.wall}`);
    if (!model) {
      issues.push({
        code: 'unknown.opening',
        severity: 'error',
        message: t(lang, 'issue.unknownOption', { value: o.model }),
        openingId: o.id,
      });
      continue;
    }
    const len = wallLength(config, o.wall);
    const pieces = wallSegments(config, o.wall);
    if (pieces.every((g) => o.width > g.s1 - g.s0 - 2 * lim.cornerGap + EPS)) {
      issues.push({
        code: 'opening.tooWide',
        severity: 'error',
        message: t(lang, 'issue.openingTooWide', { opening: label, wall: wallName }),
        openingId: o.id,
      });
    } else if (
      !pieces.some(
        (g) =>
          o.x - o.width / 2 >= g.s0 + lim.cornerGap - EPS &&
          o.x + o.width / 2 <= g.s1 - lim.cornerGap + EPS,
      )
    ) {
      issues.push({
        code: 'opening.corner',
        severity: 'error',
        message: t(lang, 'issue.openingCorner', {
          opening: label,
          gap: formatNumber(lang, lim.cornerGap),
        }),
        openingId: o.id,
      });
    }

    const s0 = Math.max(-len / 2, o.x - o.width / 2);
    const s1 = Math.min(len / 2, o.x + o.width / 2);
    const top = minWallTop(config, catalog.roof, o.wall, s0, s1);
    const needed = model.sill + o.height + lim.topGap;
    if (needed > top + EPS) {
      // How much the eave height must grow so the opening fits at this position.
      const minHeight = round2(config.height + (needed - top));
      issues.push({
        code: 'opening.tooHigh',
        severity: 'error',
        message: t(lang, 'issue.openingTooHigh', {
          opening: label,
          min: formatNumber(lang, minHeight),
        }),
        openingId: o.id,
      });
    }
  }

  // Overlaps per wall
  for (const wall of ['front', 'back', 'left', 'right'] as const) {
    const onWall = config.openings
      .filter((o) => o.wall === wall)
      .map((o) => {
        const model = catalog.openings.find((m) => m.id === o.model);
        return { o, sill: model?.sill ?? 0 };
      })
      .sort((a, b) => a.o.x - b.o.x);
    for (let i = 0; i < onWall.length; i++) {
      for (let j = i + 1; j < onWall.length; j++) {
        const a = onWall[i]!;
        const b = onWall[j]!;
        const horizontal =
          Math.abs(a.o.x - b.o.x) < (a.o.width + b.o.width) / 2 + lim.openingGap - EPS;
        const vertical =
          a.sill < b.sill + b.o.height + lim.openingGap - EPS &&
          b.sill < a.sill + a.o.height + lim.openingGap - EPS;
        if (horizontal && vertical) {
          issues.push({
            code: 'opening.overlap',
            severity: 'error',
            message: t(lang, 'issue.openingOverlap', {
              opening: openingLabel(config, b.o, lang),
              wall: t(lang, `wall.${wall}`),
            }),
            openingId: b.o.id,
          });
        }
      }
    }
  }

  // Tenant rules
  const metrics = garageMetrics(config, catalog.roof);
  // Openings must sit on a clad wall (doors are also allowed in slat walls, e.g. kennels).
  for (const o of config.openings) {
    const label = openingLabel(config, o, lang);
    const wall = t(lang, `wall.${o.wall}`).toLowerCase();
    const infill = config.walls[o.wall];
    let key: MessageKey | null = null;
    if (config.house === o.wall) key = 'issue.openingOnHouse';
    else if (infill === 'open') key = 'issue.openingOnOpenWall';
    else if (infill === 'slats' && o.type !== 'door') key = 'issue.openingOnSlats';
    if (key)
      issues.push({
        code: 'opening.wallInfill',
        severity: 'error',
        message: t(lang, key, { opening: label, wall }),
        openingId: o.id,
      });
  }

  for (const recess of recessesOf(config)) {
    const min = catalog.recess?.size.min ?? 0.5;
    const max = recessLimits(config, recess.corner);
    if (
      recess.width < min - EPS ||
      recess.depth < min - EPS ||
      recess.width > max.width + EPS ||
      recess.depth > max.depth + EPS
    )
      issues.push({
        code: `recess.${recess.corner}`,
        severity: 'error',
        message: t(lang, 'issue.recess', {
          corner: t(lang, `corner.${recess.corner}`).toLowerCase(),
        }),
      });
  }

  for (const annex of annexesOf(config)) {
    const r = catalog.annex?.width ?? { min: 1, max: 6 };
    if (annex.width < r.min - EPS || annex.width > r.max + EPS)
      issues.push({
        code: `range.annex.${annex.side}`,
        severity: 'error',
        message: t(lang, 'issue.annexRange', {
          min: formatNumber(lang, r.min),
          max: formatNumber(lang, r.max),
        }),
      });
    if (config.house === annex.side)
      issues.push({ code: 'annex.house', severity: 'error', message: t(lang, 'issue.annexHouse') });
    const clearance = annexClearance(config, catalog.roof, annex);
    if (clearance !== null && clearance < 1.8 - EPS)
      issues.push({
        code: `annex.low.${annex.side}`,
        severity: clearance < 1.2 ? 'error' : 'warning',
        message: t(lang, 'issue.annexLow', { value: formatNumber(lang, clearance) }),
      });
  }

  for (const rule of catalog.rules) {
    switch (rule.kind) {
      case 'minWallHeightForGate': {
        const offending = gates.filter((g) => gateKindOf(catalog, g) === rule.gateKind);
        if (offending.length > 0 && config.height < rule.minHeight - EPS) {
          issues.push({
            code: `rule.minWallHeightForGate.${rule.gateKind}`,
            severity: rule.severity,
            message: loc(rule.message, lang),
            openingId: offending[0]!.id,
          });
        }
        break;
      }
      case 'addonRequiresGate': {
        const addon = catalog.addons.find((a) => a.kind === rule.addonKind);
        if (!addon || !config.addons.includes(addon.id)) break;
        const ok = gates.some((g) => {
          const k = gateKindOf(catalog, g);
          return k !== undefined && rule.gateKinds.includes(k);
        });
        if (!ok) {
          issues.push({
            code: `rule.addonRequiresGate.${rule.addonKind}`,
            severity: rule.severity,
            message: loc(rule.message, lang),
          });
        }
        break;
      }
      case 'addonExcludedByCladding': {
        const addon = catalog.addons.find((a) => a.kind === rule.addonKind);
        if (
          addon &&
          config.addons.includes(addon.id) &&
          (rule.claddings.includes(config.roofCladding) ||
            rule.claddings.includes(config.wallCladding))
        )
          issues.push({
            code: `rule.addonExcluded.${rule.addonKind}`,
            severity: rule.severity,
            message: loc(rule.message, lang),
          });
        break;
      }
      case 'areaNotice': {
        if (metrics.footprint > rule.maxArea + EPS) {
          issues.push({
            code: 'rule.areaNotice',
            severity: rule.severity,
            message: loc(rule.message, lang),
          });
        }
        break;
      }
    }
  }

  return issues;
}

export function hasBlockingIssues(issues: Issue[]): boolean {
  return issues.some((i) => i.severity === 'error');
}
