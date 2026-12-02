// Dev-time asset prep: node src/client/characters/tools/buildCast.mjs <KayKit Characters/gltf dir>
// Merges each KayKit Adventurers character (6 skinned parts + optional hat) into ONE skinned primitive,
// strips weapons/capes/animations, and writes an animation-only GLB (shared Rig_Medium skeleton).
import { NodeIO } from "@gltf-transform/core";
import { prune } from "@gltf-transform/functions";
import { Matrix4, Vector3 } from "three";
import path from "node:path";

const src = process.argv[2];
const out = path.resolve("public/assets/characters");
const io = new NodeIO();

const LOOKS = [
  { out: "knight", file: "Knight", hat: "Knight_Helmet" },
  { out: "knight_bare", file: "Knight" },
  { out: "mage", file: "Mage", hat: "Mage_Hat" },
  { out: "mage_bare", file: "Mage" },
  { out: "barbarian", file: "Barbarian", hat: "Barbarian_Hat" },
  { out: "barbarian_bare", file: "Barbarian" },
  { out: "rogue", file: "Rogue" },
  { out: "rogue_hooded", file: "Rogue_Hooded" },
];

const KEEP_ANIMS = new Set(["Unarmed_Idle", "Idle", "Walking_A", "Walking_B", "Running_A", "Running_B", "Interact", "Use_Item",
  "PickUp", "Hit_A", "Hit_B", "Block_Hit", "Dodge_Left", "Dodge_Right", "Dodge_Forward", "Dodge_Backward", "Death_A", "Death_A_Pose", "Death_B",
  "Sit_Floor_Down", "Sit_Floor_Idle", "Sit_Floor_Pose", "Cheer", "Lie_Idle", "Throw", "Unarmed_Melee_Attack_Punch_A", "Unarmed_Pose"]);

const m4 = (n) => new Matrix4().fromArray(n.getWorldMatrix());

for (const look of LOOKS) {
  const doc = await io.read(`${src}/${look.file}.glb`);
  const root = doc.getRoot();
  const skin = root.listSkins()[0];
  const joints = skin.listJoints();
  const skinned = root.listNodes().filter((n) => n.getMesh() && n.getSkin());
  const parts = [];
  for (const n of skinned) parts.push({ node: n, kind: "skin" });
  // keep only the (hooded) head variant that matches the look
  const wantHood = look.out === "rogue_hooded";
  const filtered = parts.filter((p) => !/Head_Hooded/.test(p.node.getName()) || wantHood);
  const finalParts = filtered.filter((p) => wantHood || !/Head_Hooded/.test(p.node.getName()));
  const W = m4(skinned[0]).invert();
  const headIdx = joints.findIndex((j) => j.getName() === "head");
  const arrays = { P: [], N: [], U: [], J: [], W: [], I: [] };
  let base = 0;
  let material = null;
  const push = (prim, xform, normalXform, jointOverride) => {
    material = material || prim.getMaterial();
    const pos = prim.getAttribute("POSITION"), nor = prim.getAttribute("NORMAL"), uv = prim.getAttribute("TEXCOORD_0");
    const jt = prim.getAttribute("JOINTS_0"), wt = prim.getAttribute("WEIGHTS_0");
    const idx = prim.getIndices();
    const v = new Vector3();
    for (let i = 0; i < pos.getCount(); i++) {
      const p = pos.getElement(i, []);
      v.set(p[0], p[1], p[2]).applyMatrix4(xform); arrays.P.push(v.x, v.y, v.z);
      const nn = nor.getElement(i, []);
      v.set(nn[0], nn[1], nn[2]).transformDirection(normalXform); arrays.N.push(v.x, v.y, v.z);
      const t = uv.getElement(i, []); arrays.U.push(t[0], t[1]);
      if (jointOverride !== undefined) { arrays.J.push(jointOverride, 0, 0, 0); arrays.W.push(1, 0, 0, 0); }
      else { arrays.J.push(...jt.getElement(i, [])); arrays.W.push(...wt.getElement(i, [])); }
    }
    for (let i = 0; i < idx.getCount(); i++) arrays.I.push(idx.getScalar(i) + base);
    base += pos.getCount();
  };
  const id = new Matrix4();
  for (const p of finalParts) for (const prim of p.node.getMesh().listPrimitives()) push(prim, id, id);
  if (look.hat) {
    const hat = root.listNodes().find((n) => n.getName() === look.hat);
    const x = W.clone().multiply(m4(hat));
    for (const prim of hat.getMesh().listPrimitives()) push(prim, x, x, headIdx);
  }
  const buf = root.listBuffers()[0];
  const acc = (type, arr, Ctor, normalized = false) => doc.createAccessor().setType(type).setArray(new Ctor(arr)).setBuffer(buf).setNormalized(normalized);
  const prim = doc.createPrimitive()
    .setAttribute("POSITION", acc("VEC3", arrays.P, Float32Array))
    .setAttribute("NORMAL", acc("VEC3", arrays.N, Float32Array))
    .setAttribute("TEXCOORD_0", acc("VEC2", arrays.U, Float32Array))
    .setAttribute("JOINTS_0", acc("VEC4", arrays.J, Uint8Array))
    .setAttribute("WEIGHTS_0", acc("VEC4", arrays.W, Float32Array))
    .setIndices(acc("SCALAR", arrays.I, Uint16Array))
    .setMaterial(material);
  const mesh = doc.createMesh("Body").addPrimitive(prim);
  // remove all old mesh nodes
  const rig = skinned[0].getParentNode();
  for (const n of root.listNodes()) if (n.getMesh()) n.dispose();
  const bodyNode = doc.createNode("Body").setMesh(mesh).setSkin(skin);
  rig.addChild(bodyNode);
  for (const a of root.listAnimations()) { a.listChannels().forEach((c) => c.dispose()); a.listSamplers().forEach((c) => c.dispose()); a.dispose(); }
  await doc.transform(prune());
  material.setDoubleSided(false);
  await io.write(`${out}/${look.out}.glb`, doc);
  console.log(look.out, "tris", arrays.I.length / 3);
}

// animation-only file from the Knight rig
{
  const doc = await io.read(`${src}/Knight.glb`);
  const root = doc.getRoot();
  for (const a of root.listAnimations()) if (!KEEP_ANIMS.has(a.getName())) { a.listChannels().forEach((c) => c.dispose()); a.listSamplers().forEach((c) => c.dispose()); a.dispose(); }
  for (const n of root.listNodes()) if (n.getMesh()) n.dispose();
  for (const s of root.listSkins()) s.dispose();
  await doc.transform(prune({ keepLeaves: true }));
  await io.write(`${out}/anims.glb`, doc);
  console.log("anims", root.listAnimations().map((a) => a.getName()).join(","));
}
