import { DoubleSide, FrontSide, MeshStandardMaterial, Vector2, type Material } from 'three';
import type { CatalogColor, Cladding } from '@garage/shared';
import { profileNormalMap, woodMap, type Orientation, type Profile } from './textures.js';

/**
 * Caches materials across rebuilds. The configurator rebuilds geometry on every
 * dimension change (and while animating), so materials must be stable to avoid
 * shader recompiles and texture re-uploads.
 */
export class MaterialLibrary {
  private readonly cache = new Map<string, Material>();

  private get<T extends Material>(key: string, make: () => T): T {
    let m = this.cache.get(key) as T | undefined;
    if (!m) {
      m = make();
      m.name = key;
      this.cache.set(key, m);
    }
    return m;
  }

  /** Painted or galvanized sheet with a profile normal map. */
  sheet(color: CatalogColor, profile: Profile, orientation: Orientation): MeshStandardMaterial {
    return this.get(`sheet:${color.id}:${color.hex}:${profile}:${orientation}`, () => {
      const m = new MeshStandardMaterial({ side: FrontSide });
      applyFinish(m, color);
      const normal = profileNormalMap(profile, orientation);
      if (normal) {
        m.normalMap = normal;
        m.normalScale = new Vector2(1, 1);
      }
      return m;
    });
  }

  claddingSheet(color: CatalogColor, cladding: Cladding): MeshStandardMaterial {
    return this.sheet(color, cladding.profile, cladding.orientation);
  }

  /** Flashings, corner trims, frames: same finish, no profile. */
  trim(color: CatalogColor): MeshStandardMaterial {
    return this.get(`trim:${color.id}:${color.hex}`, () => {
      const m = new MeshStandardMaterial();
      applyFinish(m, color);
      // Trims are small; a wood texture there looks noisy, so use the base tone.
      if (color.finish === 'wood') {
        m.map = null;
        m.color.set(color.hex);
      }
      return m;
    });
  }

  /** Trim material visible from both sides (gutters). */
  trimDouble(color: CatalogColor): MeshStandardMaterial {
    return this.get(`trim2:${color.id}:${color.hex}`, () => {
      const m = this.trim(color).clone();
      m.side = DoubleSide;
      return m;
    });
  }

  /** Inside face of the sheets (primer grey) or anti-condensation felt. */
  interior(felt: boolean): MeshStandardMaterial {
    return this.get(`interior:${felt}`, () =>
      felt
        ? new MeshStandardMaterial({ color: '#4E5256', roughness: 1, metalness: 0 })
        : new MeshStandardMaterial({ color: '#8F969C', roughness: 0.7, metalness: 0.3 }),
    );
  }

  /** Boards and slats: painted, galvanized or wood-textured, no sheet profile. */
  boards(color: CatalogColor): MeshStandardMaterial {
    return this.get(`boards:${color.id}:${color.hex}`, () => {
      const m = new MeshStandardMaterial();
      applyFinish(m, color);
      if (color.finish === 'wood') m.roughness = 0.75;
      return m;
    });
  }

  /** Neighbouring house facade (context only). */
  plaster(): MeshStandardMaterial {
    return this.get(
      'plaster',
      () => new MeshStandardMaterial({ color: '#E4E0D8', roughness: 0.95, metalness: 0 }),
    );
  }

  concrete(): MeshStandardMaterial {
    return this.get(
      'concrete',
      () => new MeshStandardMaterial({ color: '#8A8D8F', roughness: 0.9, metalness: 0 }),
    );
  }

  steel(): MeshStandardMaterial {
    return this.get(
      'steel',
      () => new MeshStandardMaterial({ color: '#9EA4A9', roughness: 0.45, metalness: 0.75 }),
    );
  }

  dark(): MeshStandardMaterial {
    return this.get(
      'dark',
      () => new MeshStandardMaterial({ color: '#202326', roughness: 0.5, metalness: 0.3 }),
    );
  }

  glass(): MeshStandardMaterial {
    return this.get(
      'glass',
      () =>
        new MeshStandardMaterial({
          color: '#26323A',
          roughness: 0.08,
          metalness: 0.2,
          transparent: true,
          opacity: 0.55,
          side: DoubleSide,
          depthWrite: false,
        }),
    );
  }

  polycarbonate(): MeshStandardMaterial {
    return this.get('poly', () => {
      const m = new MeshStandardMaterial({
        color: '#E8EEF2',
        roughness: 0.35,
        metalness: 0,
        transparent: true,
        opacity: 0.7,
        side: DoubleSide,
      });
      const n = profileNormalMap('trapezoid', 'vertical');
      if (n) m.normalMap = n;
      return m;
    });
  }

  dispose(): void {
    for (const m of this.cache.values()) m.dispose();
    this.cache.clear();
  }
}

function applyFinish(m: MeshStandardMaterial, color: CatalogColor): void {
  switch (color.finish) {
    case 'galvanized':
      m.color.set(color.hex);
      m.metalness = 0.85;
      m.roughness = 0.32;
      break;
    case 'wood':
      m.color.set('#FFFFFF');
      m.map = woodMap(color.hex, color.grainHex ?? color.hex);
      m.metalness = 0.1;
      m.roughness = 0.55;
      break;
    default:
      m.color.set(color.hex);
      m.metalness = 0.35;
      // Mat paint on dark sheets: a glossy black roof would mirror the sky and look grey.
      m.roughness = m.color.r + m.color.g + m.color.b < 0.18 ? 0.8 : 0.5;
  }
}
