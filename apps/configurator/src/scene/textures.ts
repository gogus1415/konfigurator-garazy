import {
  CanvasTexture,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three';

/** Concrete paver pad (running bond), generated on a small canvas. */
export function paverTexture(): Texture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b9bcbe';
  g.fillRect(0, 0, size, size);
  const rows = 8;
  const cols = 4;
  const bh = size / rows;
  const bw = size / cols;
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bw / 2 : 0;
    for (let k = -1; k < cols; k++) {
      const x = k * bw + off;
      const shade = 196 + Math.round(rnd() * 16 - 8);
      g.fillStyle = `rgb(${shade},${shade + 1},${shade + 2})`;
      g.fillRect(x + 3, r * bh + 3, bw - 6, bh - 6);
    }
  }
  // Subtle speckle for texture.
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * 10;
    for (let k = 0; k < 3; k++) img.data[i + k] = img.data[i + k]! + n;
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

/** Soft rectangular contact shadow (alpha falls off outside the footprint). */
export function contactShadowTexture(): Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  // Footprint occupies the inner 60 %; falloff over the outer 20 % on each side.
  const inner = 0.3;
  const falloff = 0.2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = Math.abs((x + 0.5) / size - 0.5);
      const v = Math.abs((y + 0.5) / size - 0.5);
      const dx = Math.max(0, u - inner);
      const dy = Math.max(0, v - inner);
      const d = Math.min(1, Math.hypot(dx, dy) / falloff);
      const a = Math.pow(1 - d, 2.2);
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return new CanvasTexture(c);
}
