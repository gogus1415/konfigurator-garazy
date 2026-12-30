import { create } from 'zustand';
import {
  annexClearance,
  annexesOf,
  newOpeningId,
  pitchOptions,
  placeOpening,
  recessAllowed,
  recessLimits,
  reflowOpenings,
  t,
  wallLength,
  type Annex,
  type Catalog,
  type Corner,
  type GarageConfig,
  type Lang,
  type Opening,
  type OpeningType,
  type PublicTenant,
  type Recess,
  type Wall,
  type WallInfill,
  validateConfig,
  wallAccepts,
} from '@garage/shared';
import type { PhotoFrame, Placement } from '../photo/placement';

export const STEPS = [
  'model',
  'dimensions',
  'roof',
  'walls',
  'openings',
  'addons',
  'summary',
] as const;
export type StepId = (typeof STEPS)[number];

export type CameraPreset = 'front' | 'side' | 'threeQuarter' | 'top' | 'back' | 'roof';

/** Camera framing used when entering a step. */
export const STEP_CAMERA: Record<StepId, CameraPreset> = {
  model: 'threeQuarter',
  dimensions: 'threeQuarter',
  roof: 'roof',
  walls: 'side',
  openings: 'front',
  addons: 'back',
  summary: 'threeQuarter',
};

export type View = 'configure' | 'inquiry' | 'thanks';

export interface PhotoSession {
  photo: HTMLCanvasElement;
  url: string;
  frame: PhotoFrame;
  placement: Placement;
}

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
  /** Preset the configuration started from (highlighted in the Model step). */
  presetId: string | null;
  visited: Set<StepId>;
  view: View;
  showDims: boolean;
  open: boolean;
  selectedOpening: string | null;
  dragging: boolean;
  camera: { preset: CameraPreset; nonce: number; wall?: Wall };
  sitePhoto: string | null;
  /** Loaded photo and garage position, kept while the dialog is closed. */
  photoSession: PhotoSession | null;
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
  applyPreset(id: string): void;
  /** Gate/door or slat colour; choosing the wall colour clears the override. */
  setAccentColor(field: 'openingColor' | 'slatColor', id: string): void;
  setWallInfill(wall: Wall, infill: WallInfill): void;
  /** Add or change the canopy at a wall; null removes it. */
  setAnnex(side: Wall, annex: Partial<Omit<Annex, 'side'>> | null): void;
  /** Add or change a corner recess; null removes it. */
  setRecess(corner: Corner, size: Partial<Omit<Recess, 'corner'>> | null): void;
  setFrameProfile(id: string): void;
  setHouse(wall: Wall | null): void;
  selectOpening(id: string | null): void;
  setDragging(d: boolean): void;
  toggleDims(): void;
  toggleOpen(): void;
  requestCamera(preset: CameraPreset, wall?: Wall): void;
  setView(v: View): void;
  setSitePhoto(png: string | null): void;
  setPhotoSession(session: PhotoSession | null): void;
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
  product: 'garage',
  walls: { front: 'clad', back: 'clad', left: 'clad', right: 'clad' },
  annex: null,
  house: null,
  openingColor: null,
  slatColor: null,
};

const OPPOSITE: Record<Wall, Wall> = { front: 'back', back: 'front', left: 'right', right: 'left' };

/** Drop openings that cannot sit on a wall with the given infill. */
function keepOpenings(config: GarageConfig): Opening[] {
  return config.openings.filter((o) => wallAccepts(config, o.wall, o.type));
}

function snapToStep(value: number, min: number, max: number, step: number): number {
  const v = Math.min(max, Math.max(min, value));
  let snapped = min + Math.round((v - min) / step) * step;
  // A limit between two steps: stay below it.
  while (snapped > max + 1e-9) snapped -= step;
  return Math.round(Math.max(min, snapped) * 1000) / 1000;
}

function withAnnexes(config: GarageConfig, list: Annex[]): GarageConfig {
  const [first = null, ...more] = list;
  return { ...config, annex: first, moreAnnexes: more };
}

/** Bring choices that depend on the size back into range, then place the openings again. */
function settle(config: GarageConfig, catalog: Catalog): GarageConfig {
  let next = config;
  if (config.roof.pitch) {
    // Too steep for this width: take the steepest pitch that still fits.
    const fitting = pitchOptions(config, catalog.roof)
      .filter((p) => p.fits && p.deg <= config.roof.pitch! + 1e-6)
      .map((p) => p.deg);
    const pitch = fitting.length ? Math.max(...fitting) : undefined;
    next = { ...next, roof: { ...next.roof, pitch } };
  }
  if (config.recesses?.length) {
    const size = catalog.recess?.size ?? { min: 0.5, max: 6, step: 0.25, default: 1.5 };
    let kept: Recess[] = [];
    for (const r of config.recesses) {
      if (!recessAllowed(config, r.corner)) continue;
      const lim = recessLimits({ ...next, recesses: kept }, r.corner);
      if (lim.width < size.min || lim.depth < size.min) continue;
      const fit = (v: number, max: number) =>
        snapToStep(v, size.min, Math.min(size.max, max), size.step);
      kept = [
        ...kept,
        { corner: r.corner, width: fit(r.width, lim.width), depth: fit(r.depth, lim.depth) },
      ];
    }
    next = { ...next, recesses: kept };
  }
  return reflowOpenings(next, catalog);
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
  step: 'model',
  presetId: null,
  visited: new Set<StepId>(['model']),
  view: 'configure',
  showDims: true,
  open: false,
  selectedOpening: null,
  dragging: false,
  camera: { preset: 'threeQuarter', nonce: 0 },
  sitePhoto: null,
  photoSession: null,
  toast: null,
  thanks: null,
  arOpen: false,
  photoOpen: false,

  init(tenant, config, lang) {
    const preset = tenant.catalog.presets.find(
      (p) => JSON.stringify(p.config) === JSON.stringify(config),
    );
    set({
      tenant,
      config: reflowOpenings(config, tenant.catalog),
      lang,
      presetId: preset?.id ?? null,
    });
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
    set({ config: settle({ ...config, [field]: v }, tenant.catalog) });
  },

  setRoof(patch) {
    const { tenant, config } = get();
    if (!tenant) return;
    set({
      config: settle({ ...config, roof: { ...config.roof, ...patch } }, tenant.catalog),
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
    for (const wall of WALL_ORDER[type].filter((w) => wallAccepts(config, w, type))) {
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

  setAccentColor(field, id) {
    const { config } = get();
    set({ config: { ...config, [field]: id === config.wallColor ? null : id } });
  },

  applyPreset(id) {
    const { tenant, camera } = get();
    const preset = tenant?.catalog.presets.find((p) => p.id === id);
    if (!tenant || !preset) return;
    set({
      config: reflowOpenings(structuredClone(preset.config), tenant.catalog),
      presetId: id,
      selectedOpening: null,
      open: false,
      camera: { preset: 'threeQuarter', nonce: camera.nonce + 1 },
    });
  },

  setWallInfill(wall, infill) {
    const { config, tenant } = get();
    if (!tenant) return;
    const next: GarageConfig = {
      ...config,
      walls: { ...config.walls, [wall]: infill },
      house: config.house === wall ? null : config.house,
    };
    set({ config: settle({ ...next, openings: keepOpenings(next) }, tenant.catalog) });
  },

  setAnnex(side, patch) {
    const { tenant, config } = get();
    if (!tenant) return;
    const current = annexesOf(config);
    const existing = current.find((a) => a.side === side);
    if (patch === null) {
      set({
        config: withAnnexes(
          config,
          current.filter((a) => a.side !== side),
        ),
      });
      return;
    }
    const range = tenant.catalog.annex?.width ?? { min: 1, max: 6, step: 0.25, default: 2.5 };
    const annex: Annex = {
      ...(existing ?? { width: range.default, front: 'open', back: 'open', outer: 'open' }),
      ...patch,
      side,
    };
    annex.width = snapToStep(annex.width, range.min, range.max, range.step);
    let next: Annex[];
    if (existing) next = current.map((a) => (a === existing ? annex : a));
    else {
      // At the limit the oldest canopy makes room, so one tap moves a single canopy.
      const max = tenant.catalog.annex?.maxCount ?? 1;
      next = [...current.slice(Math.max(0, current.length - max + 1)), annex];
    }
    if (!existing && patch.width === undefined) {
      // New canopy: start with a width that keeps a car-friendly clear height.
      while (
        annex.width - range.step >= range.min - 1e-9 &&
        (annexClearance(withAnnexes(config, next), tenant.catalog.roof, annex) ?? 99) < 2
      ) {
        annex.width = snapToStep(annex.width - range.step, range.min, range.max, range.step);
      }
    }
    // The canopy cannot stand where the house is.
    const house = config.house === side ? null : config.house;
    set({ config: { ...withAnnexes(config, next), house } });
  },

  setRecess(corner, patch) {
    const { tenant, config } = get();
    if (!tenant) return;
    const { catalog } = tenant;
    const others = (config.recesses ?? []).filter((r) => r.corner !== corner);
    let recesses = others;
    if (patch !== null) {
      const size = catalog.recess?.size ?? { min: 0.75, max: 4, step: 0.25, default: 1.5 };
      const limits = recessLimits(config, corner);
      const old = config.recesses?.find((r) => r.corner === corner);
      const fit = (v: number, max: number) =>
        snapToStep(v, size.min, Math.min(size.max, max), size.step);
      if (limits.width < size.min || limits.depth < size.min) return;
      recesses = [
        ...others,
        {
          corner,
          width: fit(patch.width ?? old?.width ?? size.default, limits.width),
          depth: fit(patch.depth ?? old?.depth ?? size.default, limits.depth),
        },
      ];
    }
    // Gates, doors and windows keep their size: the recess stops where they would not fit.
    const clashes = (c: GarageConfig) =>
      validateConfig(c, catalog, 'pl').filter((i) => i.openingId && i.severity === 'error').length;
    const before = clashes(config);
    const min = catalog.recess?.size.min ?? 0.75;
    const step = catalog.recess?.size.step ?? 0.25;
    const at = (width: number, depth: number) =>
      settle(
        {
          ...config,
          recesses: recesses.map((r) => (r.corner === corner ? { corner, width, depth } : r)),
        },
        catalog,
      );
    const wanted = recesses.find((r) => r.corner === corner);
    let next = settle({ ...config, recesses }, catalog);
    if (wanted && clashes(next) > before) {
      const sizes: [number, number][] = [];
      for (let w = wanted.width; w >= min - 1e-6; w -= step)
        for (let d = wanted.depth; d >= min - 1e-6; d -= step) sizes.push([w, d]);
      sizes.sort((a, b) => b[0] * b[1] - a[0] * a[1]);
      const fitting = sizes.map(([w, d]) => at(w, d)).find((c) => clashes(c) <= before);
      if (!fitting) {
        get().showToast(t(get().lang, 'recess.noRoom'));
        return;
      }
      next = fitting;
    }
    set({ config: next });
  },

  setFrameProfile(id) {
    set({ config: { ...get().config, frameProfile: id } });
  },

  setHouse(wall) {
    const { tenant, config } = get();
    if (!tenant) return;
    let next: GarageConfig = { ...config, house: wall };
    if (wall) {
      next.walls = { ...config.walls, [wall]: 'open' };
      const canopies = annexesOf(config);
      if (canopies.some((a) => a.side === wall))
        next = withAnnexes(
          next,
          canopies.filter((a) => a.side !== wall),
        );
      // The roof drains away from the house wall.
      if (next.roof.type !== 'gable' || wall === 'left' || wall === 'right') {
        const types = tenant.catalog.roof.types;
        const type =
          next.roof.type === 'gable' ? (types.includes('mono') ? 'mono' : 'gable') : next.roof.type;
        const slope = OPPOSITE[wall];
        if (type !== 'gable' && tenant.catalog.roof.monoSlopes.includes(slope)) {
          next.roof = { ...next.roof, type, slope };
        }
      }
    }
    next = { ...next, openings: keepOpenings(next) };
    set({ config: settle(next, tenant.catalog) });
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
  setPhotoSession(photoSession) {
    set({ photoSession });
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
      step: 'model',
      presetId: null,
      visited: new Set(['model']),
      view: 'configure',
      thanks: null,
      sitePhoto: null,
      photoSession: null,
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
