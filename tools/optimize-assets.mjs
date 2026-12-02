#!/usr/bin/env node
// Optimise GLB/glTF assets with gltf-transform: meshopt geometry + (WebP | KTX2) textures (<= 2048 px).
// Usage: node tools/optimize-assets.mjs [inputDir=public/assets] [--out <dir>] [--in-place] [--textures webp|ktx2|none]
//   --out <dir>   mirror the optimised files into <dir> (keep it OUTSIDE public/ so only one copy ships).
//   --in-place    replace the inputs (git is the backup).
// Output is loadable by the game: the GLTFLoaders call setMeshoptDecoder(MeshoptDecoder), WebP is native in all target browsers.
// The cast textures are re-tinted per look on a 2D canvas (characterFactory.makeLookTexture), which needs a raster image,
// so the default is WebP. `--textures ktx2` needs the `toktx` binary (KTX-Software) and is only safe for assets that are
// never read back through a canvas.
// Skinned character GLBs are optimised with join/flatten/instance/palette/simplify OFF: the code looks nodes up by name
// (Body, chest, head, footl, ...) and the rig must stay intact.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync, mkdirSync, renameSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flagVal = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const inPlace = args.includes("--in-place");
const outDir = flagVal("--out") ? resolve(flagVal("--out")) : null;
const wantTex = flagVal("--textures") ?? "webp";
const valued = new Set(["--out", "--textures"]);
const positional = args.filter((a, i) => !a.startsWith("--") && !valued.has(args[i - 1]));
const input = resolve(root, positional[0] ?? "public/assets");
const cli = join(root, "node_modules", ".bin", "gltf-transform");
if (!existsSync(cli)) { console.error("gltf-transform CLI missing: run npm install"); process.exit(1); }
if (!inPlace && !outDir) { console.error("pass --out <dir> (outside public/) or --in-place"); process.exit(1); }

const hasToktx = spawnSync("toktx", ["--version"], { stdio: "ignore" }).status === 0;
let texture = wantTex;
if (texture === "ktx2" && !hasToktx) { console.warn("[optimize-assets] toktx not found -> falling back to WebP."); texture = "webp"; }

function* walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(glb|gltf)$/i.test(f)) yield p;
  }
}

const safe = ["--simplify", "false", "--join", "false", "--flatten", "false", "--instance", "false", "--palette", "false"];
let failed = 0, n = 0;
for (const file of walk(input)) {
  const rel = relative(input, file).replace(/\.gltf$/i, ".glb");
  const out = inPlace ? `${file}.tmp.glb` : join(outDir, rel);
  if (!inPlace) mkdirSync(dirname(out), { recursive: true });
  const texArgs = texture === "none" ? [] : ["--texture-compress", texture, "--texture-size", "2048"];
  const r = spawnSync(cli, ["optimize", file, out, "--compress", "meshopt", ...texArgs, ...safe], { stdio: "inherit" });
  if (r.status !== 0) { failed++; console.error(`failed: ${relative(root, file)}`); continue; }
  if (inPlace) renameSync(out, file.replace(/\.gltf$/i, ".glb"));
  n++;
}
console.log(`[optimize-assets] ${n} optimised, ${failed} failed (${input}) texture=${texture}`);
process.exit(failed ? 1 : 0);
