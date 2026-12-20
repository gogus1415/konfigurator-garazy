import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type Material,
} from 'three';

export type V3 = [number, number, number];

/**
 * Quad from four corners (in order around the edge) with explicit UVs in metres.
 * The winding is fixed so that the face normal points along `facing`.
 */
export function quad(
  corners: [V3, V3, V3, V3],
  uvs: [[number, number], [number, number], [number, number], [number, number]],
  facing: V3,
): BufferGeometry {
  const [a, b, c] = corners.map((p) => new Vector3(...p)) as [Vector3, Vector3, Vector3];
  const n = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
  const flip = n.dot(new Vector3(...facing)) < 0;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(corners.flat(), 3));
  g.setAttribute('uv', new Float32BufferAttribute(uvs.flat(), 2));
  g.setIndex(flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

/** Copy of a geometry facing the opposite way (reversed winding, negated normals). */
export function flipped(src: BufferGeometry): BufferGeometry {
  const g = src.clone();
  const index = g.getIndex();
  if (index) {
    const arr = index.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const t = arr[i + 1]!;
      arr[i + 1] = arr[i + 2]!;
      arr[i + 2] = t;
    }
    index.needsUpdate = true;
  } else {
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < pos.count; i += 3) {
      for (const attr of [pos, uv]) {
        if (!attr) continue;
        for (let k = 0; k < attr.itemSize; k++) {
          const t = attr.getComponent(i + 1, k);
          attr.setComponent(i + 1, k, attr.getComponent(i + 2, k));
          attr.setComponent(i + 2, k, t);
        }
      }
    }
  }
  const normal = g.getAttribute('normal');
  if (normal) {
    for (let i = 0; i < normal.count; i++) {
      normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
    }
    normal.needsUpdate = true;
  }
  return g;
}

const unitBox = new BoxGeometry(1, 1, 1);
export function sharedUnitBox(): BoxGeometry {
  return unitBox;
}

/** Axis-aligned box mesh centred at `center`. */
export function box(size: V3, center: V3, material: Material, name?: string): Mesh {
  const m = new Mesh(new BoxGeometry(...size), material);
  m.position.set(...center);
  if (name) m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

const X = new Vector3(1, 0, 0);

/**
 * Matrix for a unit box stretched into a beam from `a` to `b` with a square
 * cross-section. `roll` keeps one face aligned to the given up vector.
 */
export function beamMatrix(a: Vector3, b: Vector3, section: number, depth = section): Matrix4 {
  const dir = new Vector3().subVectors(b, a);
  const len = dir.length();
  const q = new Quaternion().setFromUnitVectors(X, dir.clone().normalize());
  const mid = new Vector3().addVectors(a, b).multiplyScalar(0.5);
  return new Matrix4().compose(mid, q, new Vector3(len, section, depth));
}

/** Mesh for a single beam (used where instancing is not worth it). */
export function beam(a: V3, b: V3, section: number, material: Material, depth = section): Mesh {
  const m = new Mesh(sharedUnitBox(), material);
  m.applyMatrix4(beamMatrix(new Vector3(...a), new Vector3(...b), section, depth));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
