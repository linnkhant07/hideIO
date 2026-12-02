import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

// Shared body kit: KayKit Adventurers (CC0). Each model was pre-merged by tools/buildCast.mjs into ONE skinned
// primitive on the shared Rig_Medium skeleton. 10 looks = 5 base models (+hat/no-hat variants) x palette remap.

export interface Look {
  key: string;
  cast: string;            // matches PlayerView.name (case-insensitive substring) when possible
  model: string;
  hueGrey: number;         // outfit colour the grey/steel palette swatches are tinted to (deg)
  hueShift: number;        // rotation for the already-coloured swatches (deg)
  sat: number;
  height: number;          // body scale multipliers
  width: number;
  accessory?: "cap" | "headband" | "glasses" | "bowtie" | "bunhair";
  accessoryColor?: number;
  lift?: number;           // lightness added to tinted greys (default 0.3)
}

const LOOKS: Look[] = [
  { key: "jaesuk", cast: "jae-suk", model: "knight_bare", hueGrey: 205, hueShift: 0, sat: 0.62, height: 1.0, width: 1.0, accessory: "glasses", accessoryColor: 0x24243e },
  { key: "jongkook", cast: "jong-kook", model: "barbarian", hueGrey: 4, hueShift: 330, sat: 0.7, height: 1.06, width: 1.1 },
  { key: "haha", cast: "haha", model: "rogue", hueGrey: 12, hueShift: 25, sat: 0.75, height: 0.9, width: 1.0, accessory: "cap", accessoryColor: 0xff5a5f },
  { key: "sukjin", cast: "suk-jin", model: "mage_bare", hueGrey: 150, hueShift: 80, sat: 0.5, height: 1.04, width: 1.06, accessory: "bowtie", accessoryColor: 0xffd23f },
  { key: "jihyo", cast: "ji-hyo", model: "mage", hueGrey: 262, hueShift: 300, sat: 0.55, height: 0.96, width: 0.94 },
  { key: "kwangsoo", cast: "kwang-soo", model: "rogue_hooded", hueGrey: 95, hueShift: 120, sat: 0.62, height: 1.1, width: 0.92 },
  { key: "sechan", cast: "se-chan", model: "barbarian_bare", lift: 0.06, hueGrey: 24, hueShift: 0, sat: 0.55, height: 0.93, width: 0.98, accessory: "headband", accessoryColor: 0xfff200 },
  { key: "somin", cast: "so-min", model: "mage", hueGrey: 330, hueShift: 40, sat: 0.6, height: 0.9, width: 0.92 },
  { key: "yeeun", cast: "ye-eun", model: "knight_bare", hueGrey: 172, hueShift: 250, sat: 0.55, height: 0.94, width: 0.94, accessory: "bunhair", accessoryColor: 0x3a2a2a },
  { key: "seho", cast: "se-ho", lift: 0.1, model: "knight", hueGrey: 38, hueShift: 170, sat: 0.92, height: 1.0, width: 1.03 },
];

export interface CastAssets {
  models: Map<string, THREE.Object3D>;
  clips: Map<string, THREE.AnimationClip>;
  baseTextures: Map<string, HTMLImageElement | ImageBitmap | HTMLCanvasElement | OffscreenCanvas>;
  scale: number;           // model units -> metres (character is ~1.8 m tall)
}

const MODELS = ["knight", "knight_bare", "mage", "mage_bare", "barbarian", "barbarian_bare", "rogue", "rogue_hooded"];

export async function loadCastAssets(baseUrl: string): Promise<CastAssets> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder); // optimised GLBs (tools/optimize-assets.mjs) use EXT_meshopt_compression
  const url = (f: string) => `${baseUrl}assets/characters/${f}.glb`;
  const [animGltf, ...gltfs] = await Promise.all([loader.loadAsync(url("anims")), ...MODELS.map((m) => loader.loadAsync(url(m)))]);
  const models = new Map<string, THREE.Object3D>();
  const baseTextures = new Map<string, CastAssets["baseTextures"] extends Map<string, infer V> ? V : never>();
  gltfs.forEach((g, i) => {
    models.set(MODELS[i], g.scene);
    const body = g.scene.getObjectByName("Body") as THREE.SkinnedMesh | undefined;
    const map = body && (body.material as THREE.MeshStandardMaterial).map;
    if (map && map.image) baseTextures.set(MODELS[i], map.image as ImageBitmap);
  });
  const clips = new Map<string, THREE.AnimationClip>();
  for (const c of animGltf.animations) clips.set(c.name, c);
  // bind pose height of the head top -> scale to 1.78 m
  const probe = models.get("knight_bare") as THREE.Object3D;
  const box = new THREE.Box3();
  probe.updateMatrixWorld(true);
  probe.traverse((o) => {
    const sm = o as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh) {
      sm.geometry.computeBoundingBox();
      const b = sm.geometry.boundingBox as THREE.Box3;
      box.union(b);
    }
  });
  const scale = 1.78 / Math.max(0.01, box.max.y - box.min.y);
  return { models, clips, baseTextures, scale };
}

// ---------- palette remap (shared geometry, per-look texture) ----------
function rgb2hsl(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return [h, s, l];
}
function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t: number) => {
    t = (t + 1) % 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function makeLookTexture(src: CastAssets["baseTextures"] extends Map<string, infer V> ? V : never, look: Look): THREE.CanvasTexture {
  const N = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(src as CanvasImageSource, 0, 0, N, N);
  const img = ctx.getImageData(0, 0, N, N);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const [h, s, l] = rgb2hsl(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
    // skin-like swatches stay put (soft mask on lightness)
    const skin = h >= 12 && h <= 42 && s > 0.28 && l > 0.5 ? smooth(0.52, 0.66, l) : 0;
    let nh = h, ns = s, nl = l;
    if (s < 0.22 && l > 0.1 && l < 0.9) {
      // steel / grey -> saturated outfit colour (keeps the gradient's shading)
      const k = smooth(0.1, 0.3, l) * (1 - smooth(0.78, 0.9, l));
      nh = look.hueGrey;
      ns = s + (look.sat - s) * k;
      nl = Math.min(0.92, l * 0.72 + (look.lift ?? 0.3) * k);
    } else if (s >= 0.22) {
      nh = h + look.hueShift;
      ns = Math.min(1, s * 1.05);
      nl = Math.min(0.95, l * 0.9 + 0.1);
    }
    const [r, g, b] = hsl2rgb(nh, ns, nl);
    d[i] = (r * (1 - skin) + (d[i] / 255) * skin) * 255;
    d[i + 1] = (g * (1 - skin) + (d[i + 1] / 255) * skin) * 255;
    d[i + 2] = (b * (1 - skin) + (d[i + 2] / 255) * skin) * 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false; // glTF convention
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------- accessories (merged into one extra mesh, rigidly parented to the head bone) ----------
function accessoryGeometry(kind: NonNullable<Look["accessory"]>): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
    parts.push(g.index ? g.toNonIndexed() : g);
  };
  // dimensions in head-local metres (head ~0.30 wide); +Z is the character's face direction
  switch (kind) {
    case "cap":
      add(new THREE.SphereGeometry(0.17, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), 0, 0.02, 0, 0, 0, 0, 1, 0.95, 1.05);
      add(new THREE.CylinderGeometry(0.15, 0.15, 0.015, 20, 1, false, -Math.PI / 2, Math.PI), 0, 0.03, 0.12, 0, 0, 0, 1, 1, 0.9);
      break;
    case "headband":
      add(new THREE.TorusGeometry(0.162, 0.02, 8, 24), 0, 0.075, 0, Math.PI / 2, 0, 0, 1, 1.05, 1);
      add(new THREE.BoxGeometry(0.1, 0.03, 0.03), -0.1, 0.075, -0.15, 0, 0.5, 0.2);
      add(new THREE.BoxGeometry(0.1, 0.03, 0.03), -0.12, 0.05, -0.17, 0, 0.8, -0.4);
      break;
    case "glasses":
      add(new THREE.TorusGeometry(0.05, 0.009, 6, 20), -0.07, 0.02, 0.165);
      add(new THREE.TorusGeometry(0.05, 0.009, 6, 20), 0.07, 0.02, 0.165);
      add(new THREE.BoxGeometry(0.05, 0.01, 0.01), 0, 0.035, 0.165);
      break;
    case "bowtie":
      add(new THREE.ConeGeometry(0.06, 0.1, 12), -0.06, -0.2, 0.12, 0, 0, Math.PI / 2);
      add(new THREE.ConeGeometry(0.06, 0.1, 12), 0.06, -0.2, 0.12, 0, 0, -Math.PI / 2);
      add(new THREE.SphereGeometry(0.03, 8, 8), 0, -0.2, 0.12);
      break;
    case "bunhair":
      add(new THREE.SphereGeometry(0.09, 14, 12), 0, 0.19, -0.04);
      add(new THREE.SphereGeometry(0.17, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), 0, 0.015, -0.01, 0, 0, 0, 1, 1, 1.05);
      break;
  }
  const geo = mergeNonIndexed(parts);
  geo.computeVertexNormals();
  return geo;
}

function mergeNonIndexed(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0;
  for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array as Float32Array, o * 3);
    nor.set((p.attributes.normal?.array ?? new Float32Array(p.attributes.position.count * 3)) as Float32Array, o * 3);
    o += p.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  return g;
}

export interface CharacterRig {
  look: Look;
  root: THREE.Group;              // world placement (x, z, yaw)
  model: THREE.Group;             // scaled body, faces -Z
  skeletonRoot: THREE.Object3D;
  body: THREE.SkinnedMesh;
  bodyMaterial: THREE.MeshStandardMaterial;
  shadowOnly: THREE.Material;
  accessory: THREE.Mesh | null;
  tagAnchor: THREE.Object3D;      // child of the chest bone, sits on the back surface, +Z = outward
  dispose(): void;
}

const geoCache = new Map<string, THREE.BufferGeometry>();
const shadowOnlyMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

export function pickLook(index: number, name: string, taken: Set<string>): Look {
  const n = name.toLowerCase();
  const byName = LOOKS.find((l) => n.includes(l.cast) || n.includes(l.cast.replace("-", " ")) || n.includes(l.cast.replace("-", "")));
  if (byName && !taken.has(byName.key)) return byName;
  for (let i = 0; i < LOOKS.length; i++) {
    const l = LOOKS[(index + i) % LOOKS.length];
    if (!taken.has(l.key)) return l;
  }
  return LOOKS[index % LOOKS.length];
}

const textureCache = new Map<string, THREE.CanvasTexture>();

export function createCharacterRig(assets: CastAssets, look: Look): CharacterRig {
  const template = assets.models.get(look.model) as THREE.Object3D;
  const skeletonRoot = cloneSkinned(template) as THREE.Object3D;
  const body = skeletonRoot.getObjectByName("Body") as THREE.SkinnedMesh;
  // shared geometry across clones of the same model
  const g = geoCache.get(look.model) ?? body.geometry;
  geoCache.set(look.model, g);
  body.geometry = g;
  let tex = textureCache.get(look.key);
  if (!tex) {
    const src = assets.baseTextures.get(look.model) as NonNullable<ReturnType<CastAssets["baseTextures"]["get"]>>;
    tex = makeLookTexture(src, look);
    textureCache.set(look.key, tex);
  }
  const bodyMaterial = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0, envMapIntensity: 0.6 });
  body.material = bodyMaterial;
  body.castShadow = true;
  body.receiveShadow = false;
  body.frustumCulled = false; // skinned bounds are bind-pose only

  const model = new THREE.Group();
  model.name = `char_${look.key}`;
  skeletonRoot.rotation.y = Math.PI; // KayKit faces +Z, game forward is -Z
  model.add(skeletonRoot);
  model.scale.set(assets.scale * look.width, assets.scale * look.height, assets.scale * look.width);
  const root = new THREE.Group();
  root.add(model);

  // bind-pose placement of tag + accessories
  model.updateMatrixWorld(true);
  const chest = skeletonRoot.getObjectByName("chest") as THREE.Object3D;
  const head = skeletonRoot.getObjectByName("head") as THREE.Object3D;
  const tagAnchor = new THREE.Object3D();
  {
    // find the back surface at chest height (model faces -Z after the flip, so back is +Z in model-root space)
    const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
    const cw = new THREE.Vector3().setFromMatrixPosition(chest.matrixWorld).applyMatrix4(inv);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    const toModel = new THREE.Matrix4().multiplyMatrices(inv, body.matrixWorld);
    let back = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toModel);
      if (Math.abs(v.y - cw.y) < 0.12 / assets.scale * 0.5 && Math.abs(v.x) < 0.18 / assets.scale) back = Math.max(back, v.z);
    }
    if (!isFinite(back)) back = cw.z + 0.25;
    // placement in model-root space: on the back, slightly above chest centre; facing +Z (outward, rear)
    const place = new THREE.Matrix4().compose(
      new THREE.Vector3(cw.x, cw.y + 0.02 / assets.scale, back + 0.012 / assets.scale),
      new THREE.Quaternion(),
      new THREE.Vector3(1 / assets.scale, 1 / assets.scale, 1 / assets.scale),
    );
    const worldPlace = new THREE.Matrix4().multiplyMatrices(model.matrixWorld, place);
    const local = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(chest.matrixWorld).invert(), worldPlace);
    local.decompose(tagAnchor.position, tagAnchor.quaternion, tagAnchor.scale);
    chest.add(tagAnchor);
  }

  let accessory: THREE.Mesh | null = null;
  if (look.accessory) {
    // head centre / size from the vertices skinned to the head bone (bind pose, model-root space)
    const skinIdx = g.attributes.skinIndex as THREE.BufferAttribute, skinW = g.attributes.skinWeight as THREE.BufferAttribute;
    const headIdx = body.skeleton.bones.findIndex((bn) => bn.name === "head");
    const pos = g.attributes.position as THREE.BufferAttribute;
    const toModel = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(model.matrixWorld).invert(), body.matrixWorld);
    const hb = new THREE.Box3();
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (skinIdx.getComponent(i, k) === headIdx) w += skinW.getComponent(i, k);
      if (w > 0.6) hb.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(toModel));
    }
    const centre = hb.getCenter(new THREE.Vector3());
    const headMetres = (hb.max.x - hb.min.x) * assets.scale * look.width;
    const s = headMetres / 0.34;
    const key = `acc_${look.accessory}`;
    const ag = geoCache.get(key) ?? accessoryGeometry(look.accessory);
    geoCache.set(key, ag);
    const mat = new THREE.MeshStandardMaterial({ color: look.accessoryColor ?? 0xffffff, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide });
    accessory = new THREE.Mesh(ag, mat);
    accessory.userData.mat = mat;
    accessory.castShadow = true;
    const A = new THREE.Matrix4().compose(centre, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)), new THREE.Vector3().setScalar(s / assets.scale));
    const headInModel = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(model.matrixWorld).invert(), head.matrixWorld);
    new THREE.Matrix4().multiplyMatrices(headInModel.invert(), A).decompose(accessory.position, accessory.quaternion, accessory.scale);
    head.add(accessory);
  }

  return {
    look, root, model, skeletonRoot, body, bodyMaterial, shadowOnly: shadowOnlyMaterial, accessory, tagAnchor,
    dispose() {
      bodyMaterial.dispose();
      // the accessory's own material lives in userData while the body is hidden (mesh.material is the shared shadow-only one)
      (accessory?.userData.mat as THREE.Material | undefined)?.dispose();
      body.skeleton.dispose();
    },
  };
}
