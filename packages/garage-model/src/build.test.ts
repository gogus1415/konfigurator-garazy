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
import { buildGarage, MODEL, POST, SLAT, spanAbove } from './index.js';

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

/* ------------------------------------------------------------------ */
/* Reference fixtures: models recreated from manufacturer photos      */
/* (photos are only a reference and are not part of the repository). */
/* ------------------------------------------------------------------ */

const preset = (id: string): GarageConfig => {
  const p = catalog.presets.find((x) => x.id === id);
  if (!p) throw new Error(`no preset ${id}`);
  return p.config;
};

function materialOf(m: Mesh): { name: string } {
  return m.material as unknown as { name: string };
}

describe('fixture: modern garage 7×6, white wide panels, graphite trims, shallow gable', () => {
  const c = preset('modern-dwuspadowy');
  const model = buildGarage(c, catalog);

  it('has the photographed proportions', () => {
    expect([c.width, c.length, c.height]).toEqual([7, 6, 2.5]);
    expect(c.roof.type).toBe('gable');
    // Shallow roof: ridge about 0.9 m above the eaves.
    expect(roofRise(c, catalog.roof)).toBeGreaterThan(0.8);
    expect(roofRise(c, catalog.roof)).toBeLessThan(1.0);
  });

  it('walls are white softline panels, trims and corners graphite', () => {
    for (const w of meshes(model.root, 'wall:')) {
      expect(materialOf(w).name).toMatch(/^sheet:ral-9010:.*:softline:horizontal$/);
    }
    const corners = meshes(model.root, 'corner-trim');
    expect(corners).toHaveLength(8);
    for (const t of corners) expect(materialOf(t).name).toMatch(/^trim:ral-7016/);
  });

  it('has a sectional gate, framed windows and gutters', () => {
    const gate = c.openings.find((o) => o.type === 'gate')!;
    expect(gate.model).toBe('brama-segmentowa');
    expect(meshes(model.root, 'section-joint').length).toBeGreaterThan(2);
    // Tall narrow windows: two at the gate, one beside the side door.
    expect(meshes(model.root, 'sill')).toHaveLength(3);
    // Gate and door in graphite, contrasting with the white walls.
    const gateGroup = model.openings.get(gate.id)!;
    const sheets: string[] = [];
    gateGroup.traverse((o) => {
      if ((o as Mesh).isMesh) sheets.push(materialOf(o as Mesh).name);
    });
    expect(sheets.some((n) => /^sheet:ral-7016:.*:softline/.test(n))).toBe(true);

    expect(meshes(model.root, 'gutter')).toHaveLength(2);
  });
});

describe('fixture: kennel 3×2, slats on front and one side, wooden floor', () => {
  const c = preset('kojec');
  const model = buildGarage(c, catalog);

  it('front and right are slats, back and left clad sheet', () => {
    expect(meshes(model.root, 'wall:front')).toHaveLength(0);
    expect(meshes(model.root, 'wall:right')).toHaveLength(0);
    expect(meshes(model.root, 'wall:back')).toHaveLength(1);
    expect(meshes(model.root, 'wall:left')).toHaveLength(1);
    const slats = meshes(model.root, 'slat');
    // Board 0.12 m + gap 0.06 m from 6 cm above ground up to ~2.2 m.
    expect(slats.length).toBeGreaterThan(16);
    const b = bounds(slats);
    expect(b.max.x).toBeLessThanOrEqual(c.width / 2 + 0.01);
    expect(b.max.z).toBeLessThanOrEqual(c.length / 2 + 0.02);
  });

  it('boards leave gaps and stop below the roof', () => {
    const wall = meshes(model.root, 'wall-group:front')[0];
    expect(wall).toBeUndefined();
    const ys = meshes(model.root, 'slat')
      .filter((m) => Math.abs(m.getWorldPosition(new Vector3()).z - c.length / 2) < 0.05)
      .map((m) => m.getWorldPosition(new Vector3()).y)
      .sort((a, b) => a - b);
    const unique = [...new Set(ys.map((y) => y.toFixed(3)))].map(Number);
    expect(unique[1]! - unique[0]!).toBeCloseTo(SLAT.height + SLAT.gap, 3);
    expect(unique[unique.length - 1]!).toBeLessThan(c.height + roofRise(c, catalog.roof));
  });

  it('has a slatted door and a wooden deck on blocks', () => {
    const door = model.openings.get('o1')!;
    let doorSlats = 0;
    door.traverse((o) => {
      if (o.name === 'slat') doorSlats++;
    });
    expect(doorSlats).toBeGreaterThan(8);
    const planks = meshes(model.root, 'deck-plank');
    expect(planks.length).toBe(Math.floor((c.width - 0.06 + 0.012) / 0.152));
    expect(bounds(planks).max.y).toBeCloseTo(0.12, 3);
    expect(meshes(model.root, 'deck-block').length).toBeGreaterThanOrEqual(4);
    expect(meshes(model.root, 'deck-rim')).toHaveLength(4);
  });

  it('posts stand where slat walls meet', () => {
    // Front-right corner: both slats; front-left and back-right: slats meet sheet.
    expect(meshes(model.root, 'post')).toHaveLength(3);
    expect(meshes(model.root, 'corner-trim')).toHaveLength(2);
  });
});

describe('fixture: garage 4×6 with a 2.5×6 side canopy under the extended slope', () => {
  const c = preset('garaz-wiatka');
  const model = buildGarage(c, catalog);

  it('roof continues over the canopy at the same pitch', () => {
    const sheets = meshes(model.root, 'roof-sheet');
    const b = bounds(sheets);
    expect(b.min.x).toBeCloseTo(-c.width / 2 - MODEL.eaveOverhang, 5);
    expect(b.max.x).toBeCloseTo(c.width / 2 + 2.5 + MODEL.eaveOverhang, 5);
    const rise = roofRise(c, catalog.roof);
    const run = c.width / 2;
    const eaveY = (x: number) => c.height + rise * (1 - Math.abs(x) / run);
    // Lowest point of the canopy roof lies on the same plane.
    expect(b.min.y).toBeCloseTo(
      eaveY(c.width / 2 + 2.5 + MODEL.eaveOverhang) + MODEL.roofThickness,
      4,
    );
  });

  it('stands on posts along the outer edge with clear height for a car', () => {
    const posts = meshes(model.root, 'post');
    // Two corners and one in the middle of the 6 m edge (max. 3 m spacing).
    expect(posts).toHaveLength(3);
    for (const p of posts) {
      const at = p.getWorldPosition(new Vector3());
      expect(at.x).toBeCloseTo(c.width / 2 + 2.5 - POST.size / 2, 5);
    }
    const clear = Math.min(...posts.map((p) => bounds([p]).max.y));
    expect(clear).toBeGreaterThan(1.8);
  });

  it('the garage stays fully clad', () => {
    expect(meshes(model.root, 'wall:')).toHaveLength(4);
    expect(meshes(model.root, 'corner-trim')).toHaveLength(8);
  });
});

describe('carport attached to a house', () => {
  const c = preset('wiata-przy-domu');

  it('shows the house facade only as context', () => {
    const withHouse = buildGarage(c, catalog);
    expect(meshes(withHouse.root, 'house-wall')).toHaveLength(1);
    const exported = buildGarage(c, catalog, { context: false });
    expect(meshes(exported.root, 'house-wall')).toHaveLength(0);
    expect(meshes(exported.root, 'house-flashing')).toHaveLength(0);
  });

  it('has no posts or overhang on the house side and drains away from it', () => {
    const model = buildGarage(c, catalog);
    const posts = meshes(model.root, 'post');
    expect(posts.length).toBeGreaterThanOrEqual(2);
    for (const p of posts) expect(p.getWorldPosition(new Vector3()).x).toBeGreaterThan(0);
    const roof = bounds(meshes(model.root, 'roof-sheet'));
    expect(roof.min.x).toBeCloseTo(-c.width / 2, 5);
    expect(c.roof).toEqual({ type: 'mono', slope: 'right' });
    expect(meshes(model.root, 'wall:')).toHaveLength(0);
  });
});

describe('flat roof (modern line)', () => {
  const c = preset('modern-plaski');
  const model = buildGarage({ ...c, addons: [...c.addons, 'rynny'] }, catalog);
  const top = c.height + roofRise(c, catalog.roof) + catalog.roof.parapet;

  it('walls rise to a straight parapet with coping', () => {
    const walls = bounds(meshes(model.root, 'wall:'));
    expect(walls.max.y).toBeCloseTo(top, 5);
    expect(walls.min.y).toBeCloseTo(0, 5);
    expect(bounds(meshes(model.root, 'coping')).min.y).toBeLessThan(top);
    expect(meshes(model.root, 'coping').length).toBe(8);
  });

  it('roof hides behind the parapet: no overhang, gutters or edge trims', () => {
    const roof = bounds(meshes(model.root, 'roof-sheet'));
    expect(roof.max.x).toBeLessThan(c.width / 2);
    expect(roof.max.y).toBeLessThan(top);
    for (const n of ['gutter', 'verge-trim', 'drip-trim', 'top-trim', 'wall-top-trim']) {
      expect(meshes(model.root, n)).toHaveLength(0);
    }
  });

  it('wall area matches the analytic area', () => {
    const area0 = meshes(buildGarage({ ...c, openings: [] }, catalog).root, 'wall:').reduce(
      (s, m) => s + area(m.geometry),
      0,
    );
    expect(area0).toBeCloseTo(garageMetrics(c, catalog.roof).wallAreaGross, 4);
  });
});

describe('open structures', () => {
  it('double carport: corner posts plus intermediate posts on long sides only', () => {
    const c = preset('wiata-podwojna');
    const model = buildGarage(c, catalog);
    const posts = meshes(model.root, 'post');
    expect(posts).toHaveLength(garageMetrics(c, catalog.roof).posts);
    // No post blocks the 6 m wide entrance.
    for (const p of posts) {
      const at = p.getWorldPosition(new Vector3());
      expect(Math.abs(at.x)).toBeGreaterThan(c.width / 2 - 0.1);
    }
    expect(meshes(model.root, 'top-beam').length).toBeGreaterThanOrEqual(4);
    expect(meshes(model.root, 'steel-frame')[0]).toBeDefined();
  });

  it('openings on open walls are not built', () => {
    const c: GarageConfig = {
      ...base,
      walls: { ...base.walls, front: 'open' },
    };
    const model = buildGarage(c, catalog);
    expect(model.openings.has('o1')).toBe(false);
    expect(model.openings.has('o2')).toBe(true);
  });

  it('spanAbove finds the part of a gable top above a height', () => {
    const top: [number, number][] = [
      [-2, 2],
      [0, 3],
      [2, 2],
    ];
    expect(spanAbove(top, 1)).toEqual([-2, 2]);
    expect(spanAbove(top, 2.5)).toEqual([-1, 1]);
    expect(spanAbove(top, 3.5)).toBeNull();
  });

  it('every preset builds without errors', () => {
    for (const p of catalog.presets) {
      const m = buildGarage(p.config, catalog);
      expect(m.root.children.length).toBeGreaterThan(3);
      m.dispose();
    }
  });
});

describe('recesses, canopies and front overhang', () => {
  const plain: GarageConfig = {
    ...base,
    width: 6,
    length: 7,
    height: 2.5,
    openings: [],
    addons: [],
  };

  it('steps both walls back at the recess and puts a post under the roof corner', () => {
    const c: GarageConfig = {
      ...plain,
      recesses: [{ corner: 'frontRight', width: 2, depth: 1.5 }],
      openings: [
        { id: 'd', type: 'door', model: 'drzwi', wall: 'front', x: 2, width: 0.9, height: 1.9 },
      ],
    };
    const { root, openings } = buildGarage(c, catalog);
    const panels = meshes(root, 'wall:front').map((m) => bounds([m]));
    const back = panels.find((b) => b.min.x > 0.9)!;
    expect(back.max.x).toBeCloseTo(3);
    expect(back.max.z).toBeCloseTo(2);
    const side = meshes(root, 'wall:right').map((m) => bounds([m]));
    expect(side.some((b) => Math.abs(b.max.x - 1) < 1e-6 && Math.abs(b.max.z - 3.5) < 1e-6)).toBe(
      true,
    );
    const post = bounds(meshes(root, 'post'));
    expect(post.max.x).toBeCloseTo(3);
    expect(post.max.z).toBeCloseTo(3.5);
    expect(openings.get('d')!.position.z).toBeCloseTo(2);
    // The roof stays whole.
    const roof = bounds(meshes(root, 'roof-sheet'));
    const whole = bounds(meshes(buildGarage(plain, catalog).root, 'roof-sheet'));
    expect(roof.equals(whole)).toBe(true);
  });

  it('extends the roof over the entrance', () => {
    const c: GarageConfig = { ...plain, roof: { ...plain.roof, frontOverhang: 1 } };
    const roof = bounds(meshes(buildGarage(c, catalog).root, 'roof-sheet'));
    expect(roof.max.z).toBeCloseTo(3.5 + 1 + MODEL.gableOverhang);
    expect(roof.min.z).toBeCloseTo(-3.5 - MODEL.gableOverhang);
  });

  it('carries canopies on three sides on their own posts', () => {
    const open = { front: 'open', back: 'open', outer: 'open' } as const;
    for (const type of ['gable', 'mono', 'flat'] as const) {
      const c: GarageConfig = {
        ...plain,
        roof: { type, slope: 'back' },
        annex: { side: 'left', width: 2, ...open },
        moreAnnexes: [
          { side: 'front', width: 3, ...open, outer: 'slats' },
          { side: 'back', width: 1.5, ...open, front: 'clad' },
        ],
      };
      const { root } = buildGarage(c, catalog);
      const posts = bounds(meshes(root, 'post'));
      expect(posts.min.x).toBeCloseTo(-5);
      expect(posts.max.z).toBeCloseTo(6.5);
      expect(posts.min.z).toBeCloseTo(-5);
      root.traverse((o) => {
        const pos = (o as Mesh).geometry?.getAttribute('position');
        if (pos) for (const v of pos.array) expect(Number.isFinite(v)).toBe(true);
      });
    }
  });

  it('uses the chosen steel section', () => {
    const size = (id: string) =>
      bounds(meshes(buildGarage({ ...plain, frameProfile: id }, catalog).root, 'steel-frame')).max
        .x;
    expect(size('40x60')).not.toBeCloseTo(size('30x30'), 3);
  });
});
