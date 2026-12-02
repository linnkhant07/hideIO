// Dev-time asset prep for the semi-realistic cast (Quaternius Universal Base Characters + Universal Animation Library, CC0).
// usage: node tools/buildCast2.mjs <UBC "Universal Base Characters[Standard]" dir> <UAL1 "Universal Animation Library[Standard]" dir> <UAL2 dir>
// Writes public/assets/characters/{body_male,body_female,hair_*,ual1,ual2}.glb (meshopt + WebP, textures <= 1024/512 px).
import { NodeIO } from "@gltf-transform/core";
import { prune } from "@gltf-transform/functions";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const [ubc, ual1, ual2] = process.argv.slice(2).map((p) => path.resolve(p));
const out = path.resolve("public/assets/characters");
const cli = path.resolve("node_modules/.bin/gltf-transform");
mkdirSync(out, { recursive: true });
const safe = ["--simplify", "false", "--join", "false", "--flatten", "false", "--instance", "false", "--palette", "false"];
// meshes stay UNcompressed: meshopt/quantization normalises positions and the garment generator needs metric vertices.
const opt = (inp, outp, size, compress = "false") => {
  const r = spawnSync(cli, ["optimize", inp, outp, "--compress", compress, "--texture-compress", "webp", "--texture-size", String(size), ...safe], { stdio: "inherit" });
  if (r.status !== 0) throw new Error("optimize failed " + inp);
};
const tmp = mkdtempSync(path.join(tmpdir(), "cast2-"));

// --- bodies: swap the Dark skin texture for the Light one
const bodyDir = path.join(ubc, "Base Characters", "Godot - UE");
const texDir = path.join(ubc, "Base Characters", "Textures");
for (const [g, light] of [["Male", "T_Superhero_Male_Ligh.png"], ["Female", "T_Superhero_Female_Light_BaseColor.png"]]) {
  const d = path.join(tmp, g); mkdirSync(d);
  const gl = JSON.parse(readFileSync(path.join(bodyDir, `Superhero_${g}_FullBody.gltf`), "utf8"));
  for (const im of gl.images) {
    const name = decodeURIComponent(im.uri);
    const cands = [path.join(bodyDir, name), path.join(texDir, name), path.join(texDir, name.replace("_png.png", ".png")), path.join(texDir, "Normals Unity - Godot", name.replace("_png.png", ".png"))];
    const f = cands.find((c) => existsSync(c));
    if (!f) throw new Error("missing texture " + name);
    cpSync(f, path.join(d, name));
  }
  cpSync(path.join(texDir, light), path.join(d, light));
  gl.images.forEach((im) => { if (/Dark|Light/i.test(im.uri) && /Superhero/.test(im.uri)) im.uri = light; });
  cpSync(path.join(bodyDir, `Superhero_${g}_FullBody.bin`), path.join(d, `Superhero_${g}_FullBody.bin`));
  writeFileSync(path.join(d, "in.gltf"), JSON.stringify(gl));
  opt(path.join(d, "in.gltf"), path.join(out, `body_${g.toLowerCase()}.glb`), 1024);
}
// --- hair (rigid meshes, origin at 0)
const hairDir = path.join(ubc, "Hairstyles", "Origin at 0", "glTF (Godot)");
for (const h of ["Hair_Buns", "Hair_Long", "Hair_SimpleParted", "Hair_Buzzed", "Hair_BuzzedFemale", "Hair_Beard"]) {
  const d = path.join(tmp, h); mkdirSync(d);
  for (const f of readdirSync(hairDir)) if (f === `${h}.gltf` || f === `${h}.bin` || f.endsWith(".png")) cpSync(path.join(hairDir, f), path.join(d, f));
  opt(path.join(d, `${h}.gltf`), path.join(out, `${h.toLowerCase()}.glb`), 512);
}
// --- animation-only GLBs
const keep = {
  ual1: ["Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop", "Interact", "PickUp_Table", "Hit_Chest", "Hit_Head", "Death01", "Roll", "Sitting_Enter", "Sitting_Idle_Loop", "Push_Loop", "Idle_Talking_Loop", "Dance_Loop"],
  ual2: ["Walk_Carry_Loop", "Hit_Knockback", "Idle_Rail_Loop", "Idle_No_Loop", "Idle_TalkingPhone_Loop", "Consume"],
};
const io = new NodeIO();
for (const [k, dir] of [["ual1", ual1], ["ual2", ual2]]) {
  const f = path.join(dir, "Unreal-Godot", k === "ual1" ? "UAL1_Standard.glb" : "UAL2_Standard.glb");
  const doc = await io.read(f);
  const root = doc.getRoot();
  for (const a of root.listAnimations()) if (!keep[k].includes(a.getName())) a.dispose();
  for (const m of root.listMeshes()) m.dispose();
  for (const s of root.listSkins()) s.dispose();
  await doc.transform(prune());
  await io.write(path.join(tmp, `${k}.glb`), doc);
  opt(path.join(tmp, `${k}.glb`), path.join(out, `${k}.glb`), 256, "meshopt");
}
console.log("done ->", out);
