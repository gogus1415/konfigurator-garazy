import { create } from 'zustand';
import {
  newOpeningId,
  placeOpening,
  reflowOpenings,
  wallLength,
  type GarageConfig,
  type Lang,
  type Opening,
  type OpeningType,
  type PublicTenant,
  type Wall,
} from '@garage/shared';

export const STEPS = ['dimensions', 'roof', 'walls', 'openings', 'addons', 'summary'] as const;
export type StepId = (typeof STEPS)[number];

export type CameraPreset = 'front' | 'side' | 'threeQuarter' | 'top' | 'back' | 'roof';

/** Camera framing used when entering a step. */
export const STEP_CAMERA: Record<StepId, CameraPreset> = {
  dimensions: 'threeQuarter',
  roof: 'roof',
  walls: 'side',
  openings: 'front',
  addons: 'back',
  summary: 'threeQuarter',
};

export type View = 'configure' | 'inquiry' | 'thanks';

export interface ThanksInfo {
  number: string;
  link: string;
  screenshot: string | null;
  demo: boolean;
}

interface State {
  tenant: PublicTenant | null;
  lang: Lang;
  config: GarageConfig;
  step: StepId;
  visited: Set<StepId>;
  view: View;
  showDims: boolean;
  open: boolean;
  selectedOpening: string | null;
  dragging: boolean;
  camera: { preset: CameraPreset; nonce: number; wall?: Wall };
  sitePhoto: string | null;
  toast: string | null;
  thanks: ThanksInfo | null;
  arOpen: boolean;
  photoOpen: boolean;
}

interface Actions {
  init(tenant: PublicTenant, config: GarageConfig, lang: Lang): void;
  setLang(lang: Lang): void;
  setStep(step: StepId): void;
  nextStep(): void;
  prevStep(): void;
  setDimension(field: 'width' | 'length' | 'height', value: number): void;
  setRoof(patch: Partial<GarageConfig['roof']>): void;
  setOption(
    field: 'wallCladding' | 'roofCladding' | 'wallColor' | 'roofColor' | 'trimColor',
    value: string,
  ): void;
  addOpening(type: OpeningType): boolean;
  updateOpening(id: string, patch: Partial<Omit<Opening, 'id' | 'type'>>): void;
  moveOpening(id: string, x: number): void;
  removeOpening(id: string): void;
  toggleAddon(id: string): void;
  selectOpening(id: string | null): void;
  setDragging(d: boolean): void;
  toggleDims(): void;
  toggleOpen(): void;
  requestCamera(preset: CameraPreset, wall?: Wall): void;
  setView(v: View): void;
  setSitePhoto(png: string | null): void;
  setThanks(t: ThanksInfo | null): void;
  showToast(msg: string): void;
  setAr(open: boolean): void;
  setPhoto(open: boolean): void;
  reset(): void;
}

export type Store = State & Actions;

const EMPTY_CONFIG: GarageConfig = {
  width: 3,
  length: 5,
  height: 2.2,
  roof: { type: 'gable', slope: 'back' },
  wallCladding: 'x',
  roofCladding: 'x',
  wallColor: 'x',
  roofColor: 'x',
  trimColor: 'x',
  openings: [],
  addons: [],
};

function snapToStep(value: number, min: number, max: number, step: number): number {
  const v = Math.min(max, Math.max(min, value));
  const snapped = min + Math.round((v - min) / step) * step;
  return Math.round(Math.min(max, snapped) * 1000) / 1000;
}

/** Preferred walls when adding an opening of a given type. */
const WALL_ORDER: Record<OpeningType, Wall[]> = {
  gate: ['front', 'back', 'left', 'right'],
  door: ['right', 'left', 'front', 'back'],
  window: ['left', 'right', 'back', 'front'],
};

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useStore = create<Store>()((set, get) => ({
  tenant: null,
  lang: 'pl',
  config: EMPTY_CONFIG,
  step: 'dimensions',
  visited: new Set<StepId>(['dimensions']),
  view: 'configure',
  showDims: false,
  open: false,
  selectedOpening: null,
  dragging: false,
  camera: { preset: 'threeQuarter', nonce: 0 },
  sitePhoto: null,
  toast: null,
  thanks: null,
  arOpen: false,
  photoOpen: false,

  init(tenant, config, lang) {
    set({ tenant, config: reflowOpenings(config, tenant.catalog), lang });
  },

  setLang(lang) {
    set({ lang });
    document.documentElement.lang = lang;
  },

  setStep(step) {
    const visited = new Set(get().visited);
    visited.add(step);
    const camera = get().camera;
    set({ step, visited, camera: { preset: STEP_CAMERA[step], nonce: camera.nonce + 1 } });
  },

  nextStep() {
    const i = STEPS.indexOf(get().step);
    if (i < STEPS.length - 1) get().setStep(STEPS[i + 1]!);
  },

  prevStep() {
    const i = STEPS.indexOf(get().step);
    if (i > 0) get().setStep(STEPS[i - 1]!);
  },

  setDimension(field, value) {
    const { tenant, config } = get();
    if (!tenant) return;
    const r = tenant.catalog.dimensions[field];
    const v = snapToStep(value, r.min, r.max, r.step);
    if (v === config[field]) return;
    set({ config: reflowOpenings({ ...config, [field]: v }, tenant.catalog) });
  },

  setRoof(patch) {
    const { tenant, config } = get();
    if (!tenant) return;
    set({
      config: reflowOpenings({ ...config, roof: { ...config.roof, ...patch } }, tenant.catalog),
    });
  },

  setOption(field, value) {
    set({ config: { ...get().config, [field]: value } });
  },

  addOpening(type) {
    const { tenant, config } = get();
    if (!tenant) return false;
    const { catalog } = tenant;
    const models = catalog.openings.filter((m) => m.type === type);
    const model = models[0];
    if (!model) return false;
    if (
      type === 'gate' &&
      config.openings.filter((o) => o.type === 'gate').length >= catalog.openingLimits.maxGates
    ) {
      return false;
    }
    if (config.openings.length >= catalog.openingLimits.maxOpenings) return false;
    for (const wall of WALL_ORDER[type]) {
      // Try sizes from the most common (first) to the smallest.
      const sizes = [...model.sizes].sort((a, b) => b.width * b.height - a.width * a.height);
      const ordered = type === 'gate' ? sizes : [model.sizes[0]!, ...sizes];
      for (const size of ordered) {
        if (
          model.sill + size.height + catalog.openingLimits.topGap > config.height + 1e-6 &&
          type !== 'window'
        )
          continue;
        const len = wallLength(config, wall);
        const preferred = type === 'gate' ? 0 : type === 'door' ? len / 2 : 0;
        const x = placeOpening(
          config,
          catalog,
          { wall, width: size.width, height: size.height, sill: model.sill },
          preferred,
        );
        if (x === null) continue;
        const id = newOpeningId(config);
        const opening: Opening = {
          id,
          type,
          model: model.id,
          wall,
          x,
          width: size.width,
          height: size.height,
        };
        const camera = get().camera;
        set({
          config: { ...config, openings: [...config.openings, opening] },
          selectedOpening: id,
          camera: { preset: 'front', wall, nonce: camera.nonce + 1 },
        });
        return true;
      }
    }
    return false;
  },

  updateOpening(id, patch) {
    const { tenant, config } = get();
    if (!tenant) return;
    const { catalog } = tenant;
    const openings = config.openings.map((o) => {
      if (o.id !== id) return o;
      const next = { ...o, ...patch };
      const model = catalog.openings.find((m) => m.id === next.model);
      if (
        patch.model &&
        model &&
        !model.sizes.some((s) => s.width === next.width && s.height === next.height)
      ) {
        next.width = model.sizes[0]!.width;
        next.height = model.sizes[0]!.height;
      }
      return next;
    });
    const target = openings.find((o) => o.id === id)!;
    const others = { ...config, openings: openings.filter((o) => o.id !== id) };
    const sill = catalog.openings.find((m) => m.id === target.model)?.sill ?? 0;
    const x = placeOpening(
      others,
      catalog,
      { wall: target.wall, width: target.width, height: target.height, sill },
      patch.wall ? 0 : target.x,
    );
    if (x !== null) target.x = x;
    const camera = get().camera;
    set({
      config: { ...config, openings },
      ...(patch.wall
        ? { camera: { preset: 'front' as const, wall: patch.wall, nonce: camera.nonce + 1 } }
        : {}),
    });
  },

  moveOpening(id, desired) {
    const { tenant, config } = get();
    if (!tenant) return;
    const target = config.openings.find((o) => o.id === id);
    if (!target) return;
    const sill = tenant.catalog.openings.find((m) => m.id === target.model)?.sill ?? 0;
    const x = placeOpening(
      { ...config, openings: config.openings.filter((o) => o.id !== id) },
      tenant.catalog,
      { wall: target.wall, width: target.width, height: target.height, sill, ignoreId: id },
      desired,
    );
    if (x === null || x === target.x) return;
    set({
      config: { ...config, openings: config.openings.map((o) => (o.id === id ? { ...o, x } : o)) },
    });
  },

  removeOpening(id) {
    const { config, selectedOpening } = get();
    set({
      config: { ...config, openings: config.openings.filter((o) => o.id !== id) },
      selectedOpening: selectedOpening === id ? null : selectedOpening,
    });
  },

  toggleAddon(id) {
    const { config } = get();
    const addons = config.addons.includes(id)
      ? config.addons.filter((a) => a !== id)
      : [...config.addons, id];
    set({ config: { ...config, addons } });
  },

  selectOpening(id) {
    set({ selectedOpening: id });
  },
  setDragging(dragging) {
    set({ dragging });
  },
  toggleDims() {
    set({ showDims: !get().showDims });
  },
  toggleOpen() {
    set({ open: !get().open });
  },
  requestCamera(preset, wall) {
    set({ camera: { preset, wall, nonce: get().camera.nonce + 1 } });
  },
  setView(view) {
    set({ view });
  },
  setSitePhoto(sitePhoto) {
    set({ sitePhoto });
  },
  setThanks(thanks) {
    set({ thanks });
  },
  showToast(toast) {
    clearTimeout(toastTimer);
    set({ toast });
    toastTimer = setTimeout(() => set({ toast: null }), 2600);
  },
  setAr(arOpen) {
    set({ arOpen });
  },
  setPhoto(photoOpen) {
    set({ photoOpen });
  },
  reset() {
    const { tenant } = get();
    if (!tenant) return;
    set({
      config: tenant.defaults,
      step: 'dimensions',
      visited: new Set(['dimensions']),
      view: 'configure',
      thanks: null,
      sitePhoto: null,
      selectedOpening: null,
      open: false,
    });
  },
}));

/** Tenant is always loaded before the UI renders. */
export function useTenant(): PublicTenant {
  const t = useStore((s) => s.tenant);
  if (!t) throw new Error('Tenant not loaded');
  return t;
}
