import type { Camera, Scene, WebGLRenderer } from 'three';
import type { CameraControls } from '@react-three/drei';

/** Imperative handles shared between the scene and the UI (drag, screenshots). */
export const controlsRef: { current: (CameraControls & { cancel?: () => void }) | null } = {
  current: null,
};

export const rendererRef: {
  current: { gl: WebGLRenderer; scene: Scene; camera: Camera; invalidate: () => void } | null;
} = {
  current: null,
};

/** Name of the dimension-line group, left out of snapshots. */
export const DIMENSIONS = 'dimensions';

/** JPEG snapshot of the current view without dimension lines (their labels are DOM). */
export function captureScreenshot(): string | null {
  const r = rendererRef.current;
  if (!r) return null;
  const dims = r.scene.getObjectByName(DIMENSIONS);
  if (dims) dims.visible = false;
  r.gl.render(r.scene, r.camera);
  try {
    return r.gl.domElement.toDataURL('image/jpeg', 0.86);
  } catch {
    return null;
  } finally {
    if (dims) dims.visible = true;
    r.invalidate();
  }
}
