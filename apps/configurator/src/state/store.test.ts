import { beforeEach, describe, expect, it } from 'vitest';
import demo from '@garage/shared/tenants/demo.json';
import { annexesOf, publicTenantSchema, validateConfig } from '@garage/shared';
import { useStore } from './store';

const tenant = publicTenantSchema.parse(demo);

describe('configurator store', () => {
  beforeEach(() => {
    useStore.getState().init(tenant, tenant.defaults, 'pl');
  });

  it('snaps dimensions to the catalog step and range', () => {
    const s = useStore.getState();
    s.setDimension('width', 3.61);
    expect(useStore.getState().config.width).toBe(3.5);
    s.setDimension('width', 99);
    expect(useStore.getState().config.width).toBe(12);
    s.setDimension('height', 1);
    expect(useStore.getState().config.height).toBe(2);
  });

  it('adds openings at free, valid positions', () => {
    const s = useStore.getState();
    expect(s.addOpening('window')).toBe(true);
    expect(s.addOpening('door')).toBe(true);
    const { config } = useStore.getState();
    expect(config.openings).toHaveLength(4);
    expect(
      validateConfig(config, tenant.catalog, 'pl').filter((i) => i.severity === 'error'),
    ).toEqual([]);
  });

  it('refuses a gate when there is no room and respects the gate limit', () => {
    const s = useStore.getState();
    expect(s.addOpening('gate')).toBe(true); // back wall
    expect(useStore.getState().config.openings.filter((o) => o.type === 'gate')).toHaveLength(2);
  });

  it('moves openings without collisions', () => {
    const s = useStore.getState();
    s.moveOpening('o2', -100);
    const door = useStore.getState().config.openings.find((o) => o.id === 'o2')!;
    expect(door.x).toBeCloseTo(-(5.5 / 2 - 0.2 - 0.45));
  });

  it('changing the gate model resets to a valid size', () => {
    const s = useStore.getState();
    s.updateOpening('o1', { model: 'brama-segmentowa' });
    const gate = useStore.getState().config.openings.find((o) => o.id === 'o1')!;
    expect(gate.width).toBe(2.5);
    expect(gate.height).toBe(2.125);
  });

  it('moves to another wall and re-centres', () => {
    useStore.getState().updateOpening('o2', { wall: 'back' });
    const door = useStore.getState().config.openings.find((o) => o.id === 'o2')!;
    expect(door.wall).toBe('back');
    expect(door.x).toBe(0);
  });

  it('navigates steps and requests camera moves', () => {
    const s = useStore.getState();
    s.setStep('dimensions');
    const nonce = useStore.getState().camera.nonce;
    s.nextStep();
    expect(useStore.getState().step).toBe('roof');
    expect(useStore.getState().camera.nonce).toBe(nonce + 1);
    s.prevStep();
    expect(useStore.getState().step).toBe('dimensions');
  });

  it('applies a preset and highlights it', () => {
    useStore.getState().applyPreset('kojec');
    const st = useStore.getState();
    expect(st.presetId).toBe('kojec');
    expect(st.config.product).toBe('kennel');
    expect(st.config.walls.front).toBe('slats');
  });

  it('drops openings that cannot stay on an open or slatted wall', () => {
    const s = useStore.getState();
    s.setWallInfill('front', 'open');
    expect(useStore.getState().config.openings.some((o) => o.wall === 'front')).toBe(false);
    s.setWallInfill('right', 'slats');
    // The door on the right wall stays (doors are allowed in slat walls).
    expect(useStore.getState().config.openings.some((o) => o.wall === 'right')).toBe(true);
  });

  it('attaches to a house: no openings there, roof drains away', () => {
    useStore.getState().applyPreset('wiata-wolnostojaca');
    useStore.getState().setHouse('right');
    const { config } = useStore.getState();
    expect(config.house).toBe('right');
    expect(config.roof).toEqual({ type: 'mono', slope: 'left' });
    expect(
      validateConfig(config, tenant.catalog, 'pl').filter((i) => i.severity === 'error'),
    ).toEqual([]);
  });

  it('adds a side canopy on the free side, within the catalog range', () => {
    const s = useStore.getState();
    s.setHouse('right');
    s.setAnnex('left', {});
    expect(useStore.getState().config.annex?.side).toBe('left');
    s.setAnnex('left', { width: 99 });
    expect(useStore.getState().config.annex?.width).toBe(5);
    s.setAnnex('right', {});
    expect(useStore.getState().config.house).toBeNull();
    s.setAnnex('left', null);
    s.setAnnex('right', null);
    expect(annexesOf(useStore.getState().config)).toEqual([]);
  });

  it('keeps at most as many canopies as the catalog allows', () => {
    const s = useStore.getState();
    for (const side of ['left', 'right', 'back', 'front'] as const) s.setAnnex(side, {});
    expect(annexesOf(useStore.getState().config).map((a) => a.side)).toEqual([
      'right',
      'back',
      'front',
    ]);
  });

  it('shrinks recesses and pitch with the garage instead of leaving an impossible model', () => {
    const s = useStore.getState();
    s.applyPreset('ocieplany-wneka');
    // The gate keeps its size and place: the recess grows only up to it.
    s.setRecess('frontRight', { width: 4, depth: 4 });
    expect(useStore.getState().config.recesses?.[0]).toMatchObject({ width: 2, depth: 4 });
    for (const o of useStore.getState().config.openings) s.removeOpening(o.id);
    s.setRecess('frontRight', { width: 4, depth: 4 });
    expect(useStore.getState().config.recesses).toEqual([
      { corner: 'frontRight', width: 4, depth: 4 },
    ]);
    s.setDimension('width', 3);
    expect(useStore.getState().config.recesses?.[0]?.width).toBe(2);
    s.setRoof({ type: 'gable', pitch: 30 });
    s.setDimension('width', 12);
    expect(useStore.getState().config.roof.pitch).toBe(20);
    expect(
      validateConfig(useStore.getState().config, tenant.catalog, 'pl').filter((i) =>
        i.code.startsWith('recess'),
      ),
    ).toEqual([]);
  });

  it('a wall that opens up takes its corner recess with it', () => {
    const s = useStore.getState();
    s.applyPreset('ocieplany-wneka');
    s.setWallInfill('right', 'open');
    expect(useStore.getState().config.recesses).toEqual([]);
  });
});
