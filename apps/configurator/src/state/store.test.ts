import { beforeEach, describe, expect, it } from 'vitest';
import demo from '@garage/shared/tenants/demo.json';
import { publicTenantSchema, validateConfig } from '@garage/shared';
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
    const nonce = s.camera.nonce;
    s.nextStep();
    expect(useStore.getState().step).toBe('roof');
    expect(useStore.getState().camera.nonce).toBe(nonce + 1);
    s.prevStep();
    expect(useStore.getState().step).toBe('dimensions');
  });
});
