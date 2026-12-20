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

/** JPEG snapshot of the current view (dimension labels are DOM, so not included). */
export function captureScreenshot(): string | null {
  const r = rendererRef.current;
  if (!r) return null;
  r.gl.render(r.scene, r.camera);
  try {
    return r.gl.domElement.toDataURL('image/jpeg', 0.86);
  } catch {
    return null;
  }
}
