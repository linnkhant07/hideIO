import * as THREE from "three";

export interface Lighting {
  group: THREE.Group;
  hero: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  /** mall: single skylight sun (shadows through the atrium), legacy coloured accents off */
  setMallMode(bounds: { x: number; z: number; w: number; d: number }): void;
  followSun(x: number, z: number): void;
  accents: THREE.PointLight[]; // [jail, pink, cyan]
  setShadowSize(px: number): void;
  setAccentCount(n: number): void;
}

/** One shadow-casting hero light, a soft hemisphere fill and 3 coloured point lights (4 dynamic max). */
export function createLighting(jail: [number, number]): Lighting {
  const group = new THREE.Group();
  group.name = "lighting";

  const hemi = new THREE.HemisphereLight(0xffffff, 0xffd6ea, 1.5);
  group.add(hemi);

  // The ceiling mesh does not cast shadows, so this "sun" shines through it like a studio key light.
  const hero = new THREE.DirectionalLight(0xfff0dd, 2.0);
  hero.position.set(15, 19, 13);
  hero.target.position.set(0, 0, 0);
  hero.castShadow = true;
  hero.shadow.mapSize.set(2048, 2048);
  hero.shadow.bias = -0.0005;
  hero.shadow.normalBias = 0.02;
  const c = hero.shadow.camera;
  c.left = -29; c.right = 29; c.top = 22; c.bottom = -22; c.near = 5; c.far = 70;
  group.add(hero, hero.target);

  const jailL = new THREE.PointLight(0xffa04d, 80, 13, 2); jailL.position.set(jail[0], 2.5, jail[1] + 0.2);
  const pink = new THREE.PointLight(0xff4fa8, 9, 12, 2); pink.position.set(-9, 2.2, -12.5);
  const cyan = new THREE.PointLight(0x4fe0ff, 8, 12, 2); cyan.position.set(9, 2.2, 12.5);
  const accents = [jailL, pink, cyan];
  let mallMode = false;
  group.add(...accents);

  return {
    group, hero, hemi, accents,
    setMallMode(b) {
      mallMode = true;
      accents.forEach((l) => { l.visible = false; });
      hemi.color.set(0xfff6ea); hemi.groundColor.set(0xe9e2d6); hemi.intensity = 0.7;
      hero.color.set(0xfff4e2); hero.intensity = 1.5;
      hero.position.set(b.x + 14, 70, b.z + 22); hero.target.position.set(b.x, 0, b.z);
      const c = hero.shadow.camera; c.left = -b.w / 2 - 4; c.right = b.w / 2 + 4; c.top = b.d / 2 + 4; c.bottom = -b.d / 2 - 4; c.near = 20; c.far = 140; c.updateProjectionMatrix();
      hero.shadow.bias = -0.0004; hero.shadow.normalBias = 0.05;
    },
    followSun() { /* sun is fixed over the whole footprint: stable shadows, no swimming */ },
    setShadowSize(px) {
      if (hero.shadow.mapSize.x === px) return;
      hero.shadow.mapSize.set(px, px);
      hero.shadow.map?.dispose(); hero.shadow.map = null;
    },
    setAccentCount(n) { accents.forEach((l, i) => { l.visible = !mallMode && i < n; }); },
  };
}
