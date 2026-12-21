import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildGarage, type GarageModel } from '@garage/garage-model';
import { planBounds, type Catalog, type GarageConfig } from '@garage/shared';
import { materials } from '../scene/GarageObject';
import { contactShadowTexture } from '../scene/textures';
import type { Pose } from './homography';

/**
 * Renders the garage over a photo with a camera solved from the marked
 * corners. Uses its own small renderer (independent of the main scene).
 */
export class PhotoComposer {
  readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(50, 1, 0.05, 500);
  private readonly pivot = new Group();
  private readonly sun = new DirectionalLight('#ffffff', 2.2);
  private readonly contact: Mesh;
  private model: GarageModel | null = null;
  private width = 1;
  private height = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.scene.add(new HemisphereLight('#ffffff', '#8d8f86', 0.5));
    this.sun.position.set(5, 11, 7);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 5;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun);

    const ground = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ opacity: 0.32 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.pivot.add(ground);
    this.contact = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({
        map: contactShadowTexture(),
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    this.contact.rotation.x = -Math.PI / 2;
    this.contact.position.y = 0.004;
    this.pivot.add(this.contact);
    this.scene.add(this.pivot);
  }

  setGarage(config: GarageConfig, catalog: Catalog): void {
    this.model?.dispose();
    if (this.model) this.pivot.remove(this.model.root);
    // The inner frame is invisible from outside; skip it for a lighter render.
    this.model = buildGarage(config, catalog, { materials, frame: false, context: false });
    this.pivot.add(this.model.root);
    const b = planBounds(config);
    this.contact.scale.set((b.maxX - b.minX + 0.1) / 0.6, (b.maxZ - b.minZ + 0.1) / 0.6, 1);
    this.contact.position.x = (b.minX + b.maxX) / 2;
    const r = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 3;
    const cam = this.sun.shadow.camera;
    cam.left = -r;
    cam.right = r;
    cam.top = r;
    cam.bottom = -r;
    cam.near = 1;
    cam.far = 40;
    cam.updateProjectionMatrix();
  }

  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
  }

  /** Place the camera from a solved pose and the user's rotation/scale tweaks. */
  update(pose: Pose, rotationDeg: number, scale: number, mirrored: boolean): void {
    const [r0, r1, r2] = pose.R;
    const t = pose.t;
    // three.js camera looks down -z with +y up: flip OpenCV's y and z axes.
    // prettier-ignore
    const view = new Matrix4().set(
      r0[0], r0[1], r0[2], t[0],
      -r1[0], -r1[1], -r1[2], -t[1],
      -r2[0], -r2[1], -r2[2], -t[2],
      0, 0, 0, 1,
    );
    this.camera.matrixAutoUpdate = false;
    this.camera.matrix.copy(view.clone().invert());
    this.camera.matrixWorldNeedsUpdate = true;
    this.camera.aspect = this.width / this.height;
    this.camera.fov = (2 * Math.atan(this.height / 2 / pose.focal) * 180) / Math.PI;
    this.camera.updateProjectionMatrix();
    this.pivot.rotation.y = (rotationDeg * Math.PI) / 180;
    this.pivot.scale.set(scale, scale, mirrored ? -scale : scale);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  /** Photo + garage as a PNG data URL (JPEG fallback when the PNG is too big). */
  composite(photo: CanvasImageSource): string {
    this.render();
    const out = document.createElement('canvas');
    out.width = this.width;
    out.height = this.height;
    const ctx = out.getContext('2d')!;
    ctx.drawImage(photo, 0, 0, this.width, this.height);
    ctx.drawImage(this.renderer.domElement, 0, 0, this.width, this.height);
    const png = out.toDataURL('image/png');
    return png.length < 6_000_000 ? png : out.toDataURL('image/jpeg', 0.9);
  }

  dispose(): void {
    this.model?.dispose();
    this.renderer.dispose();
  }
}
