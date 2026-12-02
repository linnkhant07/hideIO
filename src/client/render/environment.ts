import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const ENV_INTENSITY = 0.5;
const HDR_URL = `${(import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/"}assets/env/colorful_studio_512.hdr`;

/** Poly Haven "colorful_studio" through PMREM; falls back to three's RoomEnvironment if the file is missing. */
export async function loadEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Promise<void> {
  const previous = scene.environment;
  const pmrem = new THREE.PMREMGenerator(renderer);
  let target: THREE.WebGLRenderTarget;
  try {
    const tex = await new HDRLoader().loadAsync(HDR_URL);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    target = pmrem.fromEquirectangular(tex);
    tex.dispose();
  } catch {
    target = pmrem.fromScene(new RoomEnvironment(), 0.04);
  }
  scene.environment = target.texture;
  previous?.dispose(); // context restore: the old PMREM target's contents are gone, free its handle
  scene.environmentIntensity = ENV_INTENSITY;
  pmrem.dispose();
}
