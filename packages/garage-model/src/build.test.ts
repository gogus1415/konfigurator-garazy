import { describe, expect, it } from 'vitest';
import type { Mesh } from 'three';
import { Box3, Vector3, type BufferGeometry, type Object3D } from 'three';
import demo from '@garage/shared/tenants/demo.json' with { type: 'json' };
import {
  garageMetrics,
  publicTenantSchema,
  roofRise,
  type GarageConfig,
  type MonoSlope,
} from '@garage/shared';
import { buildGarage, MODEL } from './index.js';

const tenant = publicTenantSchema.parse(demo);
const { catalog } = tenant;
const base = tenant.defaults;

function meshes(root: Object3D, prefix: string): Mesh[] {
  const out: Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if ((o as Mesh).isMesh && o.name.startsWith(prefix)) out.push(o as Mesh);
  });
  return out;
}

function bounds(objs: Object3D[]): Box3 {
  const b = new Box3();
  for (const o of objs) b.expandByObject(o);
  return b;
}

/** Surface area of a geometry (triangles), in its own units. */
function area(geo: BufferGeometry): number {
  const pos = geo.getAttribute('position');
  const idx = geo.getIndex();
  const tri = (i: number, j: number, k: number) => {
    const a = new Vector3().fromBufferAttribute(pos, i);
    const b = new Vector3().fromBufferAttribute(pos, j);
    const c = new Vector3().fromBufferAttribute(pos, k);
    return new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).length() / 2;
  };
  let s = 0;
  if (idx)
    for (let i = 0; i < idx.count; i += 3) s += tri(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
  else for (let i = 0; i < pos.count; i += 3) s += tri(i, i + 1, i + 2);
  return s;
}

const variants: { name: string; config: GarageConfig }[] = [];
for (const [w, l, h] of [
  [2, 2, 2],
  [3.5, 5.5, 2.25],
  [6, 6, 2.5],
  [12, 15, 3],
] as const) {
  variants.push({
    name: `gable ${w}×${l}×${h}`,
    config: { ...base, width: w, length: l, height: h, openings: [] },
  });
  for (const slope of ['back', 'front', 'left', 'right'] as MonoSlope[]) {
    variants.push({
      name: `mono-${slope} ${w}×${l}×${h}`,
      config: {
        ...base,
        width: w,
        length: l,
        height: h,
        roof: { type: 'mono', slope },
        openings: [],
      },
    });
  }
}

describe('walls match configured dimensions (metres)', () => {
  for (const { name, config } of variants) {
    it(name, () => {
      const model = buildGarage(config, catalog);
      const b = bounds(meshes(model.root, 'wall:'));
      expect(b.min.x).toBeCloseTo(-config.width / 2, 5);
      expect(b.max.x).toBeCloseTo(config.width / 2, 5);
      expect(b.min.z).toBeCloseTo(-config.length / 2, 5);
      expect(b.max.z).toBeCloseTo(config.length / 2, 5);
      expect(b.min.y).toBeCloseTo(0, 5);
      expect(b.max.y).toBeCloseTo(config.height + roofRise(config, catalog.roof), 5);
      // Net outer wall area equals the analytic gross area.
      const walls = meshes(model.root, 'wall:').reduce((s, m) => s + area(m.geometry), 0);
      expect(walls).toBeCloseTo(garageMetrics(config, catalog.roof).wallAreaGross, 4);
      model.dispose();
    });
  }
});

describe('roof', () => {
  it('gable roof covers the footprint plus overhangs and peaks at ridge height', () => {
    const model = buildGarage(base, catalog);
    const b = bounds(meshes(model.root, 'roof-sheet'));
    expect(b.max.x - b.min.x).toBeCloseTo(base.width + 2 * MODEL.eaveOverhang, 5);
    expect(b.max.z - b.min.z).toBeCloseTo(base.length + 2 * MODEL.gableOverhang, 5);
    expect(b.max.y).toBeCloseTo(
      base.height + roofRise(base, catalog.roof) + MODEL.roofThickness,
      5,
    );
    expect(meshes(model.root, 'ridge-cap')).toHaveLength(2);
  });

  it('mono roof drains towards the chosen side', () => {
    const c: GarageConfig = { ...base, roof: { type: 'mono', slope: 'left' } };
    const model = buildGarage(c, catalog);
    const sheet = meshes(model.root, 'roof-sheet')[0]!;
    const pos = sheet.geometry.getAttribute('position');
    let leftY = Infinity;
    let rightY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getX(i) < 0) leftY = Math.min(leftY, pos.getY(i));
      else rightY = Math.max(rightY, pos.getY(i));
    }
    expect(rightY).toBeGreaterThan(leftY);
    expect(meshes(model.root, 'ridge-cap')).toHaveLength(0);
    expect(meshes(model.root, 'top-trim')).toHaveLength(1);
  });

  it('roof sheet faces up', () => {
    const model = buildGarage(base, catalog);
    for (const m of meshes(model.root, 'roof-sheet')) {
      const n = m.geometry.getAttribute('normal');
      expect(n.getY(0)).toBeGreaterThan(0.5);
    }
  });
});

describe('openings', () => {
  it('cuts holes of the configured size', () => {
    const model = buildGarage(base, catalog);
    const front = meshes(model.root, 'wall:front')[0]!;
    const gross = garageMetrics({ ...base, openings: [] }, catalog.roof);
    const all = meshes(model.root, 'wall:').reduce((s, m) => s + area(m.geometry), 0);
    expect(all).toBeCloseTo(gross.wallAreaGross - 3.0 * 2.0 - 0.9 * 1.9, 4);
    expect(front).toBeDefined();
  });

  it('places an opening group at its wall position', () => {
    const model = buildGarage(base, catalog);
    const door = model.openings.get('o2')!;
    model.root.updateMatrixWorld(true);
    // Right wall: s = +1.4 maps to world z = -1.4.
    const leaf = new Box3().setFromObject(door);
    expect((leaf.min.z + leaf.max.z) / 2).toBeCloseTo(-1.4, 1);
    expect(leaf.max.x).toBeGreaterThan(base.width / 2);
  });

  it('every gate kind builds, opens and closes', () => {
    for (const model of ['brama-uchylna', 'brama-dwuskrzydlowa', 'brama-segmentowa']) {
      const c: GarageConfig = {
        ...base,
        height: 2.5,
        openings: [
          { id: 'g', type: 'gate', model, wall: 'front', x: 0, width: 2.5, height: 2.125 },
        ],
      };
      const m = buildGarage(c, catalog);
      const g = m.openings.get('g')!;
      m.root.updateMatrixWorld(true);
      const closed = new Box3().setFromObject(g);
      m.setOpen(1);
      m.root.updateMatrixWorld(true);
      const open = new Box3().setFromObject(g);
      expect(open.equals(closed)).toBe(false);
      m.setOpen(0);
      m.root.updateMatrixWorld(true);
      const again = new Box3().setFromObject(g);
      expect(again.min.distanceTo(closed.min)).toBeLessThan(1e-6);
    }
  });

  it('windows sit at catalog sill height', () => {
    const c: GarageConfig = {
      ...base,
      openings: [
        { id: 'w', type: 'window', model: 'okno', wall: 'left', x: 0, width: 1, height: 0.6 },
      ],
    };
    const m = buildGarage(c, catalog);
    m.root.updateMatrixWorld(true);
    const glass = new Box3();
    m.openings.get('w')!.traverse((o) => {
      if ((o as Mesh).isMesh && ((o as Mesh).material as { name: string }).name === 'glass')
        glass.expandByObject(o);
    });
    expect(glass.min.y).toBeGreaterThan(1.1);
    expect(glass.max.y).toBeLessThan(1.7);
  });

  it('invalid overlapping openings still build', () => {
    const c: GarageConfig = {
      ...base,
      openings: [
        { id: 'a', type: 'door', model: 'drzwi', wall: 'left', x: 0, width: 0.9, height: 1.9 },
        { id: 'b', type: 'door', model: 'drzwi', wall: 'left', x: 0.3, width: 0.9, height: 1.9 },
        { id: 'c', type: 'gate', model: 'brama-uchylna', wall: 'back', x: 0, width: 6, height: 3 },
      ],
    };
    expect(() => buildGarage(c, catalog)).not.toThrow();
  });
});

describe('addons', () => {
  it('adds gutters with downpipes, skylights, anchors and motor', () => {
    const c: GarageConfig = {
      ...base,
      addons: ['rynny', 'swietliki', 'kotwy', 'automat', 'filc', 'wzmocniona'],
    };
    const m = buildGarage(c, catalog);
    expect(meshes(m.root, 'gutter')).toHaveLength(2);
    expect(meshes(m.root, 'downpipe').length).toBe(12);
    expect(meshes(m.root, 'skylight').length).toBeGreaterThanOrEqual(2);
    expect(meshes(m.root, 'anchor').length).toBeGreaterThanOrEqual(4);
    expect(meshes(m.root, 'motor').filter((x) => x.name === 'motor')).toHaveLength(1);
    expect(meshes(m.root, 'drip-trim')).toHaveLength(0);
  });

  it('reinforced frame has more members', () => {
    const count = (addons: string[]) => {
      const m = buildGarage({ ...base, addons }, catalog);
      let n = 0;
      m.root.traverse((o) => {
        if (o.name === 'steel-frame') n = (o as unknown as { count: number }).count;
      });
      return n;
    };
    expect(count(['wzmocniona'])).toBeGreaterThan(count([]));
  });

  it('produces no NaN coordinates in any variant', () => {
    for (const { config } of variants) {
      const m = buildGarage(
        { ...config, openings: base.openings, addons: ['rynny', 'swietliki'] },
        catalog,
      );
      m.root.updateMatrixWorld(true);
      m.root.traverse((o) => {
        const g = (o as Mesh).geometry as BufferGeometry | undefined;
        if (!g) return;
        const arr = g.getAttribute('position').array;
        for (let i = 0; i < arr.length; i++) expect(Number.isFinite(arr[i])).toBe(true);
        expect(o.matrixWorld.elements.every(Number.isFinite)).toBe(true);
      });
    }
  });
});
