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
import { cameraFor, type PhotoFrame, type Placement } from './placement';

/**
 * Renders the garage over a photo with the camera of that photo.
 * Uses its own small renderer (independent of the main scene).
 */
export class PhotoComposer {
  readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(50, 1, 0.05, 500);
  private readonly pivot = new Group();
  private readonly sun = new DirectionalLight('#ffffff', 2.2);
  private readonly contact: Mesh;
  private model: GarageModel | null = null;
  /** Half-size of the shadow area around the garage, metres. */
  private reach = 1;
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
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 5;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);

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
    this.contact.position.z = (b.minZ + b.maxZ) / 2;
    this.reach = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 3;
  }

  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
  }

  update(frame: PhotoFrame, p: Placement): void {
    const { R, t, focal } = cameraFor(frame, p.horizon);
    const [r0, r1, r2] = R;
    // three.js camera looks down -z with +y up: flip y and z of the image axes.
    // prettier-ignore
    const view = new Matrix4().set(
      r0[0], r0[1], r0[2], t[0],
      -r1[0], -r1[1], -r1[2], -t[1],
      -r2[0], -r2[1], -r2[2], -t[2],
      0, 0, 0, 1,
    );
    this.camera.matrixAutoUpdate = false;
    this.camera.matrix.copy(view.invert());
    this.camera.matrixWorldNeedsUpdate = true;
    this.camera.aspect = this.width / this.height;
    this.camera.fov = (2 * Math.atan(this.height / 2 / focal) * 180) / Math.PI;
    this.camera.updateProjectionMatrix();

    this.pivot.position.set(p.x, 0, p.z);
    this.pivot.rotation.y = (p.rotation * Math.PI) / 180;
    this.pivot.scale.setScalar(p.size);

    // The sun keeps its direction and follows the garage.
    this.sun.position.set(p.x + 5 * p.size, 11 * p.size, p.z + 7 * p.size);
    this.sun.target.position.set(p.x, 0, p.z);
    const r = this.reach * p.size;
    const cam = this.sun.shadow.camera;
    cam.left = -r;
    cam.right = r;
    cam.top = r;
    cam.bottom = -r;
    cam.near = 0.5;
    cam.far = 40 * p.size;
    cam.updateProjectionMatrix();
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
