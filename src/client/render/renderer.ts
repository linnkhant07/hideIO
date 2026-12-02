import * as THREE from "three";

export const EXPOSURE = 0.95;

export function createRenderer(canvas: HTMLCanvasElement, debug: boolean): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, stencil: false, powerPreference: "high-performance",
    preserveDrawingBuffer: debug, // only under ?debug=1 so Playwright can read pixels
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // ACES + exposure are applied by postfx (render targets bypass renderer tone mapping); kept here for the bypass path.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  renderer.shadowMap.enabled = true;
  // three r187 removed PCFSoftShadowMap (warns); PCFShadowMap is the soft-filtered path now.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false; // overlay reports whole-frame totals (shadow + scene + post)
  return renderer;
}
