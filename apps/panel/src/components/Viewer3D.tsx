import { useEffect, useRef } from 'react';
import { PerspectiveCamera } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Catalog, GarageConfig } from '@garage/shared';
import { createStage } from '../lib/stage';

/** Interactive read-only 3D preview of an inquiry (orbit + zoom). */
export function Viewer3D({ config, catalog }: { config: GarageConfig; catalog: Catalog }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const bg = getComputedStyle(el).getPropertyValue('--c-scene').trim() || '#eef0f2';
    let stage: ReturnType<typeof createStage>;
    try {
      stage = createStage(config, catalog, bg);
    } catch {
      el.dataset.webgl = 'off';
      return;
    }
    const { renderer, scene, size, center } = stage;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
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
      stage.dispose();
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
