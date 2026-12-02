import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { AnimState, PlayerView, RenderApi } from "../api";
import { createCharacters } from "./index";

const CAST = ["Yoo Jae-suk", "Kim Jong-kook", "Haha", "Ji Suk-jin", "Song Ji-hyo", "Lee Kwang-soo", "Yang Se-chan", "Jeon So-min", "Ji Ye-eun", "Cho Se-ho"];
const STATES: AnimState[] = ["idle", "walk", "run", "rip", "struggle", "dodge", "stunned", "out", "interact", "carry", "ride"];

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf9dbe9);
scene.fog = new THREE.Fog(0xf9dbe9, 30, 70);
const hemi = new THREE.HemisphereLight(0xffffff, 0xf0b8d0, 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4e0, 2.6);
sun.position.set(6, 12, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 });
scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.9 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
const grid = new THREE.GridHelper(40, 40, 0xffa6c9, 0xffd0e2);
grid.position.y = 0.005;
scene.add(grid);

const cam = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);
const controls = new OrbitControls(cam, renderer.domElement);
controls.target.set(0, 1, 0);
const camState = { fov: 50 };
function setCam(preset: string) {
  controls.target.set(0, 1, 0);
  cam.fov = camState.fov = 50;
  if (preset === "front") cam.position.set(0, 1.6, -12.5); // camera at -Z sees faces (characters face -Z at yaw 0)
  if (preset === "back") { cam.position.set(0, 1.5, 12.5); }
  if (preset === "back8") { cam.position.set(0, 1.5, 8); cam.fov = 75; controls.target.set(0, 1.3, 0); }
  if (preset === "iso") cam.position.set(9, 6, 11);
  if (preset === "close") { cam.position.set(1.6, 1.4, 3.2); controls.target.set(0, 1.1, 0); cam.fov = 45; }
  if (preset === "face") { cam.position.set(0.5, 1.55, -2.2); controls.target.set(0, 1.45, 0); cam.fov = 35; }
  if (preset === "mid") { cam.position.set(3.4, 1.3, -3.6); controls.target.set(0, 0.9, 0); cam.fov = 45; }
  if (preset === "midback") { cam.position.set(-3.4, 1.3, 3.6); controls.target.set(0, 0.9, 0); cam.fov = 45; }
  if (preset === "side") cam.position.set(12, 1.2, 0);
  cam.updateProjectionMatrix();
  controls.update();
}
let layout: "row" | "ring" = "row";
const fake = { scene } as unknown as RenderApi;
const chars = createCharacters(fake);

const state = { anim: "idle" as AnimState, speed: 0, tear: 0, tagOn: true, t: 0 };
const views: PlayerView[] = CAST.map((name, i) => ({
  id: "p" + i, name, x: 0, z: 0, yaw: 0, speed: 0, anim: "idle", alive: true, tagOn: true, tagTear: 0, team: i % 2 ? 2 : 1,
  role: "none", tagType: i === 3 ? "double" : "normal", isMe: i === 0, ripTargetId: null, protectedT: 0,
  floor: 1, y: 0, carry: null, carryColour: 0xff5a5f, onConnector: null, inCab: null, interacting: false,
}));
let single = -1;
function place(dt: number) {
  state.t += dt;
  views.forEach((v, i) => {
    v.anim = state.anim;
    v.carry = state.anim === "carry" ? (i % 2 ? "crate" : "ball") : null;
    v.speed = state.anim === "idle" || state.anim === "out" || state.anim === "rip" || state.anim === "interact" ? 0 : state.speed;
    v.tagTear = state.tear;
    v.tagOn = state.tagOn;
    v.alive = state.anim !== "out";
    if (layout === "row") {
      // row along X; facing +Z means yaw = PI ("front" camera at +Z sees faces), set per camera preset via window.__h.faceYaw
      v.x = (i - 4.5) * 1.5;
      v.z = 0;
      v.yaw = faceYaw;
    } else {
      const R = 5 + (i % 2) * 2.2;
      const w = v.speed / R;
      const a = (i / 10) * Math.PI * 2 + state.t * w;
      v.x = Math.cos(a) * R;
      v.z = Math.sin(a) * R;
      v.yaw = Math.PI - a; // faces the direction of travel (d = (-sin a, cos a))
    }
  });
  if (single >= 0) views.forEach((v, i) => { if (i !== single) { v.x = 999; } else { v.x = 0; v.z = 0; } });
}
let faceYaw = 0; // 0 = faces -Z, so camera at -Z sees faces
const sync = (dt: number) => { place(dt); chars.sync(views, dt); };

const statesEl = document.getElementById("states") as HTMLElement;
for (const s of STATES) {
  const b = document.createElement("button");
  b.textContent = s;
  b.onclick = () => h.setState(s);
  statesEl.appendChild(b);
}
const oneShots = document.createElement("div");
for (const s of ["rip", "dodge", "stunned", "struggle"] as AnimState[]) {
  const b = document.createElement("button");
  b.className = "alt";
  b.textContent = "oneShot " + s;
  b.onclick = () => views.forEach((v) => chars.playOneShot(v.id, s));
  oneShots.appendChild(b);
}
statesEl.appendChild(oneShots);
const camsEl = document.getElementById("cams") as HTMLElement;
for (const c of ["front", "back", "back8", "iso", "close", "side"]) {
  const b = document.createElement("button");
  b.className = "alt";
  b.textContent = "cam " + c;
  b.onclick = () => h.cam(c);
  camsEl.appendChild(b);
}
const $ = (id: string) => document.getElementById(id) as HTMLInputElement;
$("speed").oninput = () => h.setSpeed(+$("speed").value);
$("tear").oninput = () => h.setTear(+$("tear").value);
$("lap").onchange = () => h.setLayout($("lap").checked ? "ring" : "row");
$("tagon").onchange = () => h.setTagOn($("tagon").checked);

const h = {
  ready: chars.ready,
  setState(s: AnimState) {
    state.anim = s;
    if (s === "walk" && state.speed < 0.3) h.setSpeed(2.4);
    if (s === "run" && state.speed < 4) h.setSpeed(5.8);
    if (s === "carry" && state.speed < 0.3) h.setSpeed(2.8);
  },
  setSpeed(v: number) { state.speed = v; $("speed").value = String(v); $("speedv").textContent = v.toFixed(2); },
  setTear(v: number) { state.tear = v; $("tear").value = String(v); $("tearv").textContent = v.toFixed(2); },
  setTagOn(v: boolean) { state.tagOn = v; $("tagon").checked = v; },
  setLayout(l: "row" | "ring") { layout = l; $("lap").checked = l === "ring"; },
  cam(c: string) { setCam(c); },
  ui(v: boolean) { (document.getElementById("ui") as HTMLElement).style.display = v ? "" : "none"; (document.getElementById("info") as HTMLElement).style.display = v ? "" : "none"; },
  faceYaw(y: number) { faceYaw = y; },
  single(i: number) { single = i; },
  advance(sec: number) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) sync(1 / 60); },
  oneShot(s: AnimState) { views.forEach((v) => chars.playOneShot(v.id, s)); },
  setHidden(i: number, v: boolean) { chars.setHidden("p" + i, v); },
  dropTag(i: number) { chars.spawnDroppedTag("p" + i, views[i].x, views[i].z + 2); },
  views, scene, renderer, chars,
  draw() { renderer.render(scene, cam); },
  info() { return { ...renderer.info.render, tris: renderer.info.render.triangles, calls: renderer.info.render.calls, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }; },
};
(window as unknown as { __h: typeof h }).__h = h;

// cam "front"/"back" naming: front sees the faces
h.cam("front");
const infoEl = document.getElementById("info") as HTMLElement;
const clock = new THREE.Timer();
let manual = new URLSearchParams(location.search).has("manual");
function loop() {
  requestAnimationFrame(loop);
  if (!manual) { clock.update(); { clock.update(); sync(Math.min(clock.getDelta(), 1 / 20)); }; };
  controls.update();
  renderer.render(scene, cam);
  const i = renderer.info.render;
  infoEl.textContent = `calls ${i.calls}  tris ${i.triangles}  (${chars.stats().characters} chars)`;
}
addEventListener("resize", () => { renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); });
manual = manual || false;
loop();
void h.ready;
