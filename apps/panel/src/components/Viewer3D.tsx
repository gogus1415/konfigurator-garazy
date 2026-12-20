import { useEffect, useRef } from 'react';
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
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildGarage, MaterialLibrary } from '@garage/garage-model';
import type { Catalog, GarageConfig } from '@garage/shared';

/** Interactive read-only 3D preview of an inquiry (orbit + zoom). */
export function Viewer3D({ config, catalog }: { config: GarageConfig; catalog: Catalog }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: false });
    } catch {
      el.dataset.webgl = 'off';
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    el.appendChild(renderer.domElement);

    const scene = new Scene();
    const bg = getComputedStyle(el).getPropertyValue('--c-scene').trim() || '#eef0f2';
    scene.background = new Color(bg);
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
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    const camera = new PerspectiveCamera(35, 1, 0.1, 200);
    const dist = Math.max(size.x, size.y, size.z) * 2.1;
    camera.position.set(center.x + dist * 0.75, center.y + dist * 0.45, center.z + dist * 0.85);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(center);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = 3;
    controls.maxDistance = 30;

    let raf = 0;
    const render = () => {
      raf = 0;
      if (controls.update()) request();
      renderer.render(scene, camera);
    };
    const request = () => {
      if (!raf) raf = requestAnimationFrame(render);
    };
    controls.addEventListener('change', request);

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      request();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      controls.dispose();
      model.dispose();
      materials.dispose();
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [config, catalog]);

  return (
    <div
      ref={host}
      className="viewer"
      aria-label="Podgląd 3D garażu – przeciągnij, aby obrócić"
      role="img"
    />
  );
}
