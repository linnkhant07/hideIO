import * as THREE from "three";
import { MAT_FILES, MAT_TILE } from "../../shared/level/mall.dressing";

const BASE = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/";
export type MatKey = keyof typeof MAT_FILES;

/** Fallback colours (also the tint behind the texture while it loads / if it is missing): procedural-PBR "plain" look. */
const FALLBACK: Record<MatKey, { c: number; r: number; m: number }> = {
  marble: { c: 0xe8e4dc, r: 0.35, m: 0 }, terrazzo: { c: 0xd9d4cb, r: 0.45, m: 0 }, wall: { c: 0xf1ece3, r: 0.85, m: 0 }, carpet: { c: 0x8a8f99, r: 0.95, m: 0 },
  wood: { c: 0xb98f63, r: 0.55, m: 0 }, ceiling: { c: 0xf4f4f2, r: 0.9, m: 0 }, metal: { c: 0xb8bcc2, r: 0.45, m: 0.55 }, concrete: { c: 0xaaa8a2, r: 0.9, m: 0 },
};

export interface MallMaterials {
  pbr: Record<MatKey, THREE.MeshStandardMaterial>;
  /** same textures, polygonOffset so decals/zone floor overlays win the depth test against the base slab */
  overlay: Record<MatKey, THREE.MeshStandardMaterial>;
  prop: THREE.MeshStandardMaterial;     // vertex-coloured, untextured furniture/shelving
  glow: THREE.MeshBasicMaterial;        // vertex-coloured emissive (HDR values > 1 feed bloom): ceiling panels, screens
  glass: THREE.MeshStandardMaterial;
  glassRail: THREE.MeshStandardMaterial;
  sign: THREE.MeshBasicMaterial;        // atlas set later
  belt: THREE.MeshStandardMaterial;
  ready: Promise<void>;
  dispose(): void;
}

export function createMallMaterials(maxAniso: number): MallMaterials {
  const loader = new THREE.TextureLoader();
  const pbr = {} as MallMaterials["pbr"], overlay = {} as MallMaterials["overlay"];
  const texs: THREE.Texture[] = [];
  const jobs: Promise<unknown>[] = [];
  const load = (file: string, key: MatKey, srgb: boolean) => loader.loadAsync(`${BASE}assets/mats/${file}`).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = maxAniso;
    const k = 1 / MAT_TILE[key];
    t.repeat.set(k, k);
    texs.push(t);
    return t;
  });
  for (const key of Object.keys(MAT_FILES) as MatKey[]) {
    const f = FALLBACK[key], id = MAT_FILES[key];
    const mk = (offset: boolean) => new THREE.MeshStandardMaterial({
      color: f.c, roughness: f.r, metalness: f.m, vertexColors: true, envMapIntensity: 0.7,
      polygonOffset: offset, polygonOffsetFactor: offset ? -2 : 0, polygonOffsetUnits: offset ? -2 : 0,
    });
    const a = mk(false), b = mk(true);
    pbr[key] = a; overlay[key] = b;
    // textures carry the colour: material colour white so vertex colours are the only tint
    jobs.push(Promise.all([load(`${id}_c.webp`, key, true), load(`${id}_n.webp`, key, false), load(`${id}_r.webp`, key, false)]).then(([c, n, r]) => {
      for (const m of [a, b]) { m.map = c; m.normalMap = n; m.roughnessMap = r; m.color.set(0xffffff); m.normalScale.set(0.8, 0.8); m.needsUpdate = true; }
    }).catch((e) => console.warn(`[render] texture ${id} failed, using plain colour`, e)));
  }
  const prop = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1, envMapIntensity: 0.6 });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const glass = new THREE.MeshStandardMaterial({ color: 0xcfe6f0, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.2 });
  const glassRail = new THREE.MeshStandardMaterial({ color: 0xdcecf2, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 1.2 });
  const sign = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  // escalator belt: procedural ribbed rubber, scrolled by the level update
  const bc = document.createElement("canvas"); bc.width = 64; bc.height = 128;
  const g = bc.getContext("2d")!;
  g.fillStyle = "#26282c"; g.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 4; i++) { g.fillStyle = "#3a3d43"; g.fillRect(0, i * 32 + 3, 64, 6); g.fillStyle = "#17181b"; g.fillRect(0, i * 32 + 24, 64, 3); }
  const bt = new THREE.CanvasTexture(bc); bt.wrapS = bt.wrapT = THREE.RepeatWrapping; bt.colorSpace = THREE.SRGBColorSpace; bt.anisotropy = maxAniso;
  const belt = new THREE.MeshStandardMaterial({ map: bt, roughness: 0.7, metalness: 0.2 });
  return {
    pbr, overlay, prop, glow, glass, glassRail, sign, belt,
    ready: Promise.all(jobs).then(() => undefined),
    dispose() {
      texs.forEach((t) => t.dispose()); bt.dispose();
      [...Object.values(pbr), ...Object.values(overlay), prop, glow, glass, glassRail, sign, belt].forEach((m) => m.dispose());
    },
  };
}
