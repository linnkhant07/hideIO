import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";

// Semi-realistic cast: Quaternius Universal Base Characters (CC0) male/female bodies + hairstyles, one shared 65-bone
// UE-style skeleton, Universal Animation Library clips (CC0). Outfits are procedural "shell" garments generated from
// the body mesh itself (triangles whose dominant bone is in the garment's bone set, pushed out along the normal),
// merged into ONE skinned mesh per character and coloured per look (base / accent / stripe vertex colours).

export type HairKey = "buns" | "long" | "simpleparted" | "buzzed" | "buzzedfemale";
export interface Outfit { top: "hoodie" | "tee"; topColor: number; topAccent: number; bottom: "pants" | "shorts"; bottomColor: number; stripe: number | null; shoes: number }
export interface Look {
  key: string; cast: string; gender: "m" | "f";
  hair: HairKey; hairColor: number; beard?: boolean; skin: number;
  outfit: Outfit;
  height: number; width: number;
  accessory?: "cap" | "headband" | "glasses";
  accessoryColor?: number;
}

const O = (top: Outfit["top"], topColor: number, topAccent: number, bottom: Outfit["bottom"], bottomColor: number, stripe: number | null, shoes: number): Outfit => ({ top, topColor, topAccent, bottom, bottomColor, stripe, shoes });
// casual Korean-variety styling: tracksuits, hoodies, tees, jeans. Distinct hair/colours so ten silhouettes read apart.
const LOOKS: Look[] = [
  { key: "jaesuk", cast: "jae-suk", gender: "m", hair: "simpleparted", hairColor: 0x2a1f19, skin: 0xfff0e6, outfit: O("hoodie", 0x2f4a7d, 0xffffff, "pants", 0x2b3445, 0xffffff, 0xf2f2f2), height: 0.97, width: 1.0, accessory: "glasses", accessoryColor: 0x1d1d22 },
  { key: "jongkook", cast: "jong-kook", gender: "m", hair: "buzzed", hairColor: 0x15110f, skin: 0xf3d9c6, outfit: O("tee", 0x1e1e22, 0xd23a3a, "shorts", 0x2f333b, null, 0xd23a3a), height: 1.06, width: 1.1 },
  { key: "haha", cast: "haha", gender: "m", hair: "simpleparted", hairColor: 0x7a3b1e, skin: 0xffe9dc, outfit: O("hoodie", 0xd8452f, 0xffd23f, "pants", 0x3a3f4a, 0xffd23f, 0xffffff), height: 0.9, width: 1.0, accessory: "cap", accessoryColor: 0xffd23f },
  { key: "sukjin", cast: "suk-jin", gender: "m", hair: "simpleparted", hairColor: 0x201814, skin: 0xf6dfd0, outfit: O("tee", 0x3e8f6a, 0xffffff, "pants", 0xc7b79c, null, 0x8a6a4d), height: 1.06, width: 1.08, beard: true },
  { key: "jihyo", cast: "ji-hyo", gender: "f", hair: "long", hairColor: 0x2a1d17, skin: 0xffeee4, outfit: O("hoodie", 0xf1d9e1, 0xffffff, "pants", 0x6a85b0, null, 0xffffff), height: 0.95, width: 0.95 },
  { key: "kwangsoo", cast: "kwang-soo", gender: "m", hair: "simpleparted", hairColor: 0x3a2a1c, skin: 0xf6dfd0, outfit: O("tee", 0xf0e6a8, 0x3b3b3f, "pants", 0x1f2330, null, 0x2b2b2f), height: 1.1, width: 0.9 },
  { key: "sechan", cast: "se-chan", gender: "m", hair: "buzzed", hairColor: 0x4b3a2a, skin: 0xf9e3d4, outfit: O("hoodie", 0x2b2f38, 0x62e0a8, "pants", 0x2b2f38, 0x62e0a8, 0x62e0a8), height: 0.94, width: 0.98 },
  { key: "somin", cast: "so-min", gender: "f", hair: "buns", hairColor: 0x3b2418, skin: 0xffeee4, outfit: O("tee", 0xff8fb4, 0xffffff, "shorts", 0x4a5a7a, null, 0xffffff), height: 0.9, width: 0.92 },
  { key: "yeeun", cast: "ye-eun", gender: "f", hair: "buzzedfemale", hairColor: 0x8a5a2b, skin: 0xfbe6d8, outfit: O("hoodie", 0x5f8f86, 0xf2efe6, "pants", 0x2d3039, 0xf2efe6, 0xf2efe6), height: 0.94, width: 0.94, accessory: "headband", accessoryColor: 0xf2efe6 },
  { key: "seho", cast: "se-ho", gender: "m", hair: "simpleparted", hairColor: 0x171210, skin: 0xf3d9c6, outfit: O("hoodie", 0xe0b13a, 0x1e1e22, "pants", 0x1e1e22, 0xe0b13a, 0xe0b13a), height: 1.0, width: 1.03 },
];

export interface CastAssets {
  bodies: Record<"m" | "f", THREE.Object3D>;
  hairs: Map<HairKey | "beard", THREE.Mesh>;
  clips: Map<string, THREE.AnimationClip>;
  scale: number;           // rig units -> metres (character is ~1.78 m tall)
}

const HAIRS: (HairKey | "beard")[] = ["buns", "long", "simpleparted", "buzzed", "buzzedfemale", "beard"];

export async function loadCastAssets(baseUrl: string): Promise<CastAssets> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const url = (f: string) => `${baseUrl}assets/characters/${f}.glb`;
  const [bm, bf, a1, a2, ...hs] = await Promise.all([loader.loadAsync(url("body_male")), loader.loadAsync(url("body_female")), loader.loadAsync(url("ual1")), loader.loadAsync(url("ual2")), ...HAIRS.map((h) => loader.loadAsync(url(`hair_${h}`)))]);
  const clips = new Map<string, THREE.AnimationClip>();
  for (const c of [...a1.animations, ...a2.animations]) clips.set(c.name, c);
  const hairs = new Map<HairKey | "beard", THREE.Mesh>();
  hs.forEach((g, i) => {
    g.scene.updateMatrixWorld(true);
    let m: THREE.Mesh | null = null;
    g.scene.traverse((o) => { if (!m && (o as THREE.Mesh).isMesh) m = o as THREE.Mesh; });
    if (m) {
      const mesh = m as THREE.Mesh;
      const geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld);   // bake the cm->m node scale into the vertices
      const copy = new THREE.Mesh(geo, mesh.material);
      hairs.set(HAIRS[i], copy);
    }
  });
  const box = new THREE.Box3();
  bm.scene.updateMatrixWorld(true);
  bm.scene.traverse((o) => { const sm = o as THREE.SkinnedMesh; if (sm.isSkinnedMesh && sm.name !== "Eyebrows") { sm.geometry.computeBoundingBox(); box.union(sm.geometry.boundingBox as THREE.Box3); } });
  const scale = 1.78 / Math.max(0.01, box.max.y - box.min.y);
  return { bodies: { m: bm.scene, f: bf.scene }, hairs, clips, scale };
}

// ---------------------------------------------------------------- garments
const TORSO = ["spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r"];
const SLEEVE_LONG = ["upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r"];
const SLEEVE_SHORT = ["upperarm_l", "upperarm_r"];
const PELVIS = ["pelvis"];
const LEG_LONG = ["thigh_l", "thigh_r", "calf_l", "calf_r"];
const LEG_SHORT = ["thigh_l", "thigh_r"];
const FEET = ["foot_l", "foot_r", "ball_l", "ball_r"];
type Part = "top" | "bottom" | "shoes";
interface GarmentGeo { geo: THREE.BufferGeometry; role: Uint8Array; part: Part[] /* per vertex via role array */ }

const garmentCache = new Map<string, THREE.BufferGeometry>();   // "m:hoodie:pants" -> merged geometry with roles in `role` attribute

/** Role codes (per vertex): 0 base, 1 accent (cuffs/hem/collar/sole), 2 stripe, then part in the high bits (<<4): 1 top, 2 bottom, 3 shoes. */
function garmentGeometry(gender: "m" | "f", body: THREE.SkinnedMesh, top: Outfit["top"], bottom: Outfit["bottom"]): THREE.BufferGeometry {
  const key = `${gender}:${top}:${bottom}`;
  const hit = garmentCache.get(key);
  if (hit) return hit;
  const g = body.geometry;
  const pos = g.attributes.position as THREE.BufferAttribute, nor = g.attributes.normal as THREE.BufferAttribute;
  const sIdx = g.attributes.skinIndex as THREE.BufferAttribute, sW = g.attributes.skinWeight as THREE.BufferAttribute;
  const bones = body.skeleton.bones;
  const nV = pos.count;
  const dom: string[] = new Array(nV);
  for (let i = 0; i < nV; i++) {
    let bi = 0, bw = -1;
    for (let k = 0; k < 4; k++) if (sW.getComponent(i, k) > bw) { bw = sW.getComponent(i, k); bi = sIdx.getComponent(i, k); }
    dom[i] = bones[bi].name;
  }
  const boneY = (n: string) => { const b = body.skeleton.bones.find((x) => x.name === n)!; b.updateWorldMatrix(true, false); return new THREE.Vector3().setFromMatrixPosition(b.matrixWorld); };
  const handL = boneY("hand_l"), handR = boneY("hand_r"), neck = boneY("neck_01"), footL = boneY("foot_l");
  const sets: { part: Part; bones: Set<string>; off: number }[] = [
    { part: "top", bones: new Set([...TORSO, ...(top === "hoodie" ? SLEEVE_LONG : SLEEVE_SHORT)]), off: top === "hoodie" ? 0.014 : 0.01 },
    { part: "bottom", bones: new Set([...PELVIS, ...(bottom === "pants" ? LEG_LONG : LEG_SHORT)]), off: 0.011 },
    { part: "shoes", bones: new Set(FEET), off: 0.013 },
  ];
  const index = g.index ? Array.from(g.index.array) : Array.from({ length: nV }, (_, i) => i);
  const P: number[] = [], N: number[] = [], SI: number[] = [], SW: number[] = [], R: number[] = [], U: number[] = [], IDX: number[] = [];
  const uv = g.attributes.uv as THREE.BufferAttribute | undefined;
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  // torso / pelvis vertical references (metric, bind pose) for hem + waistband bands
  let torsoMin = Infinity, pelvisMax = -Infinity;
  for (let i = 0; i < nV; i++) { const y = pos.getY(i); if (dom[i].startsWith("spine")) torsoMin = Math.min(torsoMin, y); if (dom[i] === "pelvis") pelvisMax = Math.max(pelvisMax, y); }
  for (const set of sets) {
    const remap = new Map<number, number>();
    // smooth membership: summed skin weight of the garment's bones; iso-contour 0.5 gives clean cut lines, offset tapers to 0 there
    const win = new Float32Array(nV);
    for (let i = 0; i < nV; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (set.bones.has(bones[sIdx.getComponent(i, k)].name)) w += sW.getComponent(i, k);
      win[i] = w;
    }
    const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const take = (i: number) => {
      let r = remap.get(i);
      if (r !== undefined) return r;
      r = P.length / 3; remap.set(i, r);
      v.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i);
      const pv = v.clone();
      v.addScaledVector(n, set.off * (0.35 + 0.65 * ss(0.5, 0.95, win[i])));
      P.push(v.x, v.y, v.z); N.push(n.x, n.y, n.z);
      SI.push(sIdx.getX(i), sIdx.getY(i), sIdx.getZ(i), sIdx.getW(i)); SW.push(sW.getX(i), sW.getY(i), sW.getZ(i), sW.getW(i));
      U.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      // role
      let role = 0;
      const b = dom[i];
      const side = pv.x >= 0 ? 1 : -1;
      const lateral = n.x * side;
      if (set.part === "top") {
        if (b.startsWith("lowerarm") && pv.distanceTo(b.endsWith("_l") ? handL : handR) < 0.11) role = 1;                 // cuffs
        else if (b.startsWith("spine") && pv.y < torsoMin + 0.07) role = 1;                                                // hem band
        else if (pv.y > neck.y - 0.075 && Math.abs(pv.x) < 0.14 && !b.startsWith("upperarm") && !b.startsWith("lowerarm")) role = 1;                  // collar
        else if ((b.startsWith("upperarm") || b.startsWith("lowerarm")) && lateral > 0.78 && Math.abs(n.y) < 0.5) role = 2;  // sleeve stripe
        if (top === "tee" && b.startsWith("upperarm") && pv.distanceTo(b.endsWith("_l") ? handL : handR) < 0.5) role = role === 2 ? 2 : role;
      } else if (set.part === "bottom") {
        if ((b.startsWith("thigh") || b.startsWith("calf")) && lateral > 0.8 && Math.abs(n.y) < 0.5) role = 2;               // leg stripe
        else if (b === "pelvis" && pv.y > pelvisMax - 0.06) role = 1;                                                      // waistband
      } else if (pv.y < footL.y - 0.06 || pv.y < 0.045) role = 1;                                                         // sole
      R.push(role | ((set.part === "top" ? 1 : set.part === "bottom" ? 2 : 3) << 4));
      return r;
    };
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t], b2 = index[t + 1], c = index[t + 2];
      if (win[a] > 0.5 && win[b2] > 0.5 && win[c] > 0.5) IDX.push(take(a), take(b2), take(c));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(SI, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(SW, 4));
  geo.setAttribute("role", new THREE.Float32BufferAttribute(R, 1));
  geo.setIndex(IDX);
  geo.computeBoundingSphere();
  garmentCache.set(key, geo);
  return geo;
}

function colorGeometry(src: THREE.BufferGeometry, o: Outfit): THREE.BufferGeometry {
  const geo = src.clone();
  const role = src.attributes.role as THREE.BufferAttribute;
  const col = new Float32Array(role.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < role.count; i++) {
    const code = role.getX(i), part = code >> 4, r = code & 15;
    let hex: number;
    if (part === 1) hex = r === 1 ? o.topAccent : r === 2 ? (o.stripe ?? o.topAccent) : o.topColor;
    else if (part === 2) hex = r === 2 && o.stripe !== null ? o.stripe : r === 1 ? o.bottomColor : o.bottomColor;
    else hex = r === 1 ? 0xf4f4f0 : o.shoes;
    c.set(hex);
    // r=2 stripe on a top without a stripe colour falls back to base (handled above); tint cuffs slightly darker for depth
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

// ---------------------------------------------------------------- accessories (merged into one extra mesh, rigidly parented to the head bone)
function accessoryGeometry(kind: NonNullable<Look["accessory"]>): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
    parts.push(g.index ? g.toNonIndexed() : g);
  };
  // dimensions in head-local metres normalised to a 0.34 wide head; +Z is the face direction
  switch (kind) {
    case "cap":
      add(new THREE.SphereGeometry(0.17, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), 0, 0.06, 0, 0, 0, 0, 1, 0.95, 1.05);
      add(new THREE.CylinderGeometry(0.15, 0.15, 0.015, 20, 1, false, -Math.PI / 2, Math.PI), 0, 0.07, 0.12, 0, 0, 0, 1, 1, 0.9);
      break;
    case "headband":
      add(new THREE.TorusGeometry(0.168, 0.02, 8, 24), 0, 0.1, 0, Math.PI / 2, 0, 0, 1, 1.05, 1);
      break;
    case "glasses":
      add(new THREE.TorusGeometry(0.05, 0.009, 6, 20), -0.07, 0.03, 0.165);
      add(new THREE.TorusGeometry(0.05, 0.009, 6, 20), 0.07, 0.03, 0.165);
      add(new THREE.BoxGeometry(0.05, 0.01, 0.01), 0, 0.045, 0.165);
      break;
  }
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
  g.computeVertexNormals();
  return g;
}

export interface CharacterRig {
  look: Look;
  root: THREE.Group;              // world placement (x, z, yaw)
  model: THREE.Group;             // scaled body, faces -Z
  skeletonRoot: THREE.Object3D;
  /** every visible mesh of the character (body, eyes, brows, clothes, hair, accessory) */
  meshes: THREE.Mesh[];
  materials: THREE.MeshStandardMaterial[];
  shadowOnly: THREE.Material;
  tagAnchor: THREE.Object3D;      // child of the spine bone, sits on the back surface, +Z = outward
  handR: THREE.Object3D;
  dispose(): void;
}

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

export function createCharacterRig(assets: CastAssets, look: Look): CharacterRig {
  const template = assets.bodies[look.gender];
  const skeletonRoot = cloneSkinned(template) as THREE.Object3D;
  const smeshes: THREE.SkinnedMesh[] = [];
  skeletonRoot.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) smeshes.push(o as THREE.SkinnedMesh); });
  const body = smeshes.find((m) => /superhero/i.test(m.name) || m.geometry.attributes.uv1 || (m.geometry.attributes.position.count > 3000)) ?? smeshes[smeshes.length - 1];
  const materials: THREE.MeshStandardMaterial[] = [];
  const meshes: THREE.Mesh[] = [];

  // body: skin tint on the shared texture
  const bodyMat = (body.material as THREE.MeshStandardMaterial).clone();
  bodyMat.color.set(look.skin).multiplyScalar(1.4); bodyMat.roughness = 0.62; bodyMat.envMapIntensity = 0.6;
  body.material = bodyMat; materials.push(bodyMat); meshes.push(body);
  for (const m of smeshes) {
    if (m === body) continue;
    const mat = (m.material as THREE.MeshStandardMaterial).clone();
    if (/brow/i.test(m.name)) mat.color.set(look.hairColor);
    m.material = mat; materials.push(mat); meshes.push(m);
  }
  for (const m of smeshes) { m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; }

  // clothes: one merged skinned mesh
  const gGeo = colorGeometry(garmentGeometry(look.gender, body, look.outfit.top, look.outfit.bottom), look.outfit);
  const clothMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, envMapIntensity: 0.5 });
  const clothes = new THREE.SkinnedMesh(gGeo, clothMat);
  clothes.bind(body.skeleton, body.bindMatrix);
  clothes.castShadow = true; clothes.frustumCulled = false; clothes.name = "Clothes";
  body.parent!.add(clothes); materials.push(clothMat); meshes.push(clothes);

  skeletonRoot.updateMatrixWorld(true);
  const find = (n: string) => skeletonRoot.getObjectByName(n) as THREE.Object3D;
  const spine = find("spine_03"), head = find("Head"), handR = find("hand_r");

  // hair (+ optional beard): rigid, parented to the head bone at bind pose
  const addRigid = (src: THREE.Mesh | undefined, color: number, rough = 0.55) => {
    if (!src) return;
    const mat = (src.material as THREE.MeshStandardMaterial).clone();
    mat.color.set(color); mat.roughness = rough; mat.side = THREE.DoubleSide;
    const m = new THREE.Mesh(src.geometry, mat);
    m.castShadow = true; m.frustumCulled = false;
    skeletonRoot.add(m); m.updateMatrixWorld(true);
    head.attach(m);
    materials.push(mat); meshes.push(m);
  };
  addRigid(assets.hairs.get(look.hair), look.hairColor);
  if (look.beard) addRigid(assets.hairs.get("beard"), look.hairColor);

  const model = new THREE.Group();
  model.name = `char_${look.key}`;
  skeletonRoot.rotation.y = Math.PI; // rig faces +Z, game forward is -Z
  model.add(skeletonRoot);
  model.scale.set(assets.scale * look.width, assets.scale * look.height, assets.scale * look.width);
  const root = new THREE.Group();
  root.add(model);
  model.updateMatrixWorld(true);

  // name tag anchor: on the back surface at mid-torso height
  const tagAnchor = new THREE.Object3D();
  {
    const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
    const bp = new THREE.Vector3().setFromMatrixPosition(spine.matrixWorld).applyMatrix4(inv);
    const pos = body.geometry.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    const toModel = new THREE.Matrix4().multiplyMatrices(inv, body.matrixWorld);
    let back = -Infinity;
    const band = 0.07 / assets.scale, half = 0.12 / assets.scale;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toModel);
      if (Math.abs(v.y - bp.y) < band && Math.abs(v.x) < half) back = Math.max(back, v.z);
    }
    if (!isFinite(back)) back = bp.z + 0.12 / assets.scale;
    back += 0.03 / assets.scale; // clothes thickness + hover
    const place = new THREE.Matrix4().compose(new THREE.Vector3(bp.x, bp.y + 0.01 / assets.scale, back), new THREE.Quaternion(), new THREE.Vector3().setScalar(1 / assets.scale));
    const worldPlace = new THREE.Matrix4().multiplyMatrices(model.matrixWorld, place);
    const local = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(spine.matrixWorld).invert(), worldPlace);
    local.decompose(tagAnchor.position, tagAnchor.quaternion, tagAnchor.scale);
    spine.add(tagAnchor);
  }

  if (look.accessory) {
    const skinIdx = body.geometry.attributes.skinIndex as THREE.BufferAttribute, skinW = body.geometry.attributes.skinWeight as THREE.BufferAttribute;
    const headIdx = body.skeleton.bones.findIndex((bn) => bn.name === "Head");
    const pos = body.geometry.attributes.position as THREE.BufferAttribute;
    const toModel = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(model.matrixWorld).invert(), body.matrixWorld);
    const hb = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (skinIdx.getComponent(i, k) === headIdx) w += skinW.getComponent(i, k);
      if (w > 0.6) hb.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(toModel));
    }
    const centre = hb.getCenter(new THREE.Vector3());
    const headMetres = (hb.max.x - hb.min.x) * assets.scale * look.width;
    const s = headMetres / 0.34;
    const mat = new THREE.MeshStandardMaterial({ color: look.accessoryColor ?? 0xffffff, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide });
    const acc = new THREE.Mesh(accessoryGeometry(look.accessory), mat);
    acc.castShadow = true; acc.frustumCulled = false;
    const A = new THREE.Matrix4().compose(centre, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)), new THREE.Vector3().setScalar(s / assets.scale));
    const headInModel = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(model.matrixWorld).invert(), head.matrixWorld);
    new THREE.Matrix4().multiplyMatrices(headInModel.invert(), A).decompose(acc.position, acc.quaternion, acc.scale);
    head.add(acc);
    materials.push(mat); meshes.push(acc);
  }

  return {
    look, root, model, skeletonRoot, meshes, materials, shadowOnly: shadowOnlyMaterial, tagAnchor, handR,
    dispose() {
      for (const m of materials) m.dispose();
      gGeo.dispose();
      body.skeleton.dispose();
    },
  };
}
