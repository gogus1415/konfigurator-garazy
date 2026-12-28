import {
  ACESFilmicToneMapping,
  Box3,
  Color,
  DirectionalLight,
  Mesh,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildGarage, MaterialLibrary } from '@garage/garage-model';
import type { Catalog, GarageConfig } from '@garage/shared';

/** Lit scene with the garage standing on a shadow-catching ground. Throws without WebGL. */
export function createStage(config: GarageConfig, catalog: Catalog, background: string) {
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  scene.background = new Color(background);
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  const sun = new DirectionalLight('#ffffff', 1.6);
  sun.position.set(6, 10, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
  scene.add(sun);

  const ground = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ opacity: 0.18 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const materials = new MaterialLibrary();
  const model = buildGarage(config, catalog, { materials, frame: false });
  model.root.traverse((o) => {
    if ((o as Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  scene.add(model.root);

  const box = new Box3().setFromObject(model.root);
  return {
    renderer,
    scene,
    sun,
    box,
    size: box.getSize(new Vector3()),
    center: box.getCenter(new Vector3()),
    dispose() {
      model.dispose();
      materials.dispose();
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}

const W = 1600;
const H = 960;

/** Pictures for an offer: from the front and from the back, as JPEG data URLs on white. */
export function renderViews(
  config: GarageConfig,
  catalog: Catalog,
): { front: string; back: string } | null {
  let stage: ReturnType<typeof createStage>;
  try {
    stage = createStage(config, catalog, '#ffffff');
  } catch {
    return null; // No WebGL: the offer is made without the pictures.
  }
  const { renderer, scene, sun, box, center } = stage;
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  const reach = box.getSize(new Vector3()).length() * 0.75;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
  sun.shadow.camera.updateProjectionMatrix();

  const camera = new PerspectiveCamera(28, W / H, 0.1, 300);
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(
    (i) =>
      new Vector3(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      ),
  );
  const shoot = (direction: Vector3) => {
    direction.normalize();
    // The closest distance from which every corner of the building fits in the frame.
    let near = 1;
    let far = 200;
    for (let i = 0; i < 24; i++) {
      const d = (near + far) / 2;
      camera.position.copy(center).addScaledVector(direction, d);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      const fits = corners.every((c) => {
        const p = c.clone().project(camera);
        return p.z < 1 && Math.abs(p.x) < 0.88 && Math.abs(p.y) < 0.88;
      });
      if (fits) far = d;
      else near = d;
    }
    camera.position.copy(center).addScaledVector(direction, far);
    camera.lookAt(center);
    sun.position.copy(center).add(new Vector3(direction.x * 4 - 3, 10, direction.z * 9));
    sun.target.position.copy(center);
    sun.target.updateMatrixWorld();
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/jpeg', 0.9);
  };
  try {
    return {
      front: shoot(new Vector3(0.75, 0.38, 1)),
      back: shoot(new Vector3(-0.75, 0.38, -1)),
    };
  } finally {
    stage.dispose();
  }
}
