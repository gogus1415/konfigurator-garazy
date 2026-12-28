import type { DataTexture, Mesh } from 'three';
import { CanvasTexture, type Material, type Object3D, type Texture } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';
import { buildGarage, MaterialLibrary } from '@garage/garage-model';
import type { Catalog, GarageConfig } from '@garage/shared';

/** Garage at 1:1 scale (metres) for AR; no inner frame (not visible from outside). */
export function buildExportModel(config: GarageConfig, catalog: Catalog): Object3D {
  const model = buildGarage(config, catalog, {
    materials: new MaterialLibrary(),
    frame: false,
    context: false,
  });
  model.root.updateMatrixWorld(true);
  return model.root;
}

export async function exportGlb(root: Object3D): Promise<Blob> {
  const data = await new GLTFExporter().parseAsync(root, { binary: true, maxTextureSize: 1024 });
  return new Blob([data as ArrayBuffer], { type: 'model/gltf-binary' });
}

/** USDZ needs image-backed textures: convert procedural DataTextures to canvases. */
function toCanvasTexture(tex: DataTexture): Texture {
  const img = tex.image as { data: Uint8Array; width: number; height: number };
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  c.getContext('2d')!.putImageData(
    new ImageData(new Uint8ClampedArray(img.data), img.width, img.height),
    0,
    0,
  );
  const out = new CanvasTexture(c);
  out.wrapS = tex.wrapS;
  out.wrapT = tex.wrapT;
  out.repeat.copy(tex.repeat);
  out.colorSpace = tex.colorSpace;
  out.flipY = false;
  return out;
}

export async function exportUsdz(root: Object3D): Promise<Blob> {
  const clone = root.clone(true);
  const converted = new Map<Material, Material>();
  clone.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = mats.map((m) => {
      const hit = converted.get(m);
      if (hit) return hit;
      const copy = m.clone() as Material & { map?: Texture | null; normalMap?: Texture | null };
      for (const key of ['map', 'normalMap'] as const) {
        const t = copy[key];
        if (t && (t as DataTexture).isDataTexture) copy[key] = toCanvasTexture(t as DataTexture);
      }
      converted.set(m, copy);
      return copy;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0]!;
  });
  const data = await new USDZExporter().parseAsync(clone, {
    quickLookCompatible: true,
    maxTextureSize: 1024,
  });
  return new Blob([data as Uint8Array<ArrayBuffer>], { type: 'model/vnd.usdz+zip' });
}

/** Android phone without WebXR AR: only Scene Viewer can show the model on the ground. */
export async function needsSceneViewer(): Promise<boolean> {
  if (!/android/i.test(navigator.userAgent)) return false;
  const xr = (
    navigator as Navigator & { xr?: { isSessionSupported(mode: string): Promise<boolean> } }
  ).xr;
  return !(await xr?.isSessionSupported('immersive-ar').catch(() => false));
}

export const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
