// Dev page: fake Snapshot + buttons for every FxEvent. Open /src/client/ui/harness.html (add ?clean=1 to hide the panel).
import * as THREE from "three";
import type { FxEvent, PlayerView, RenderApi, Snapshot } from "../api";
import { createAudio } from "../audio";
import { createEngine } from "../audio/audioEngine";
import { createMusic } from "../audio/music";
import { createSfx } from "../audio/sfx";
import { createJuice } from "../juice";
import { createUi } from "./index";
import { getSettings, updateSettings } from "./settings";

const params = new URLSearchParams(location.search);
if (params.has("clean")) document.body.classList.add("clean");

const canvas = document.getElementById("game") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfd8e3);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.5));
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0xfff1cf }));
floor.rotation.x = -Math.PI / 2; scene.add(floor);
const cam = new THREE.PerspectiveCamera(75, 1, 0.05, 100);
const cols = [0xff5c9e, 0x5eebc4, 0x8ec5ff, 0xb9a2ff, 0xff9a3c];
for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.1, 4, 8), new THREE.MeshStandardMaterial({ color: cols[i % 5] })); m.position.set(-8 + i * 1.8, 0.85, -6 - (i % 3) * 2); scene.add(m); }
const fakeRender = { scene } as unknown as RenderApi;

const ui = createUi();
const audio = createAudio();
const juice = createJuice(fakeRender);

const names = ["YOU", "Yoo Jae-suk", "Kim Jong-kook", "Haha", "Song Ji-hyo", "Ji Suk-jin", "Lee Kwang-soo", "Gary", "Jeon So-min", "Yang Se-chan"];
const state = { time: 42, limit: 180, stamina: 0.8, dodgeCd: 1, rip: 0, threatOn: false, dist: 4, bearing: Math.PI, alive: 7, play: true };
let simT = 0;

const players = (): PlayerView[] => names.map((n, i) => {
  const a = simT * (0.4 + i * 0.05) + i, r = i === 0 ? 0 : 5 + i;
  return { id: i === 0 ? "me" : "bot" + i, name: n, x: Math.cos(a) * r, z: Math.sin(a) * r, yaw: -a, speed: i === 0 ? 0 : 4.5, anim: i === 0 ? "idle" : "run", alive: true, tagOn: true, tagTear: 0, team: i % 2, role: "none", tagType: "normal", isMe: i === 0, ripTargetId: null, protectedT: 0, floor: 1 as const, y: 0, carry: null, carryColour: 0, onConnector: null, inCab: null, interacting: false };
});
const snapshot = (): Snapshot => ({
  t: simT, players: players(), dropped: [], items: [], cabs: [], spectating: null,
  hud: { mode: "ffa", time: state.time, timeLimit: state.limit || null, aliveCount: state.alive, total: 10, stamina: state.stamina, dodgeCd: state.dodgeCd, ripProgress: state.rip, threat: state.threatOn ? { dist: state.dist, bearing: state.bearing } : null, roleLine: "You are a RUNNER · Rip a tag!", floor: 1, digits: [], jailed: 0, catchersReleasedIn: 0, missions: [], cues: [], boost: false, interactProgress: 0, carryLine: "", cab: null, pa: null, role: "runner" },
});
const fire = (e: FxEvent) => { ui.onEvent(e); audio.onEvent(e); juice.onEvent(e); };
const ev: Record<string, FxEvent> = {
  ripStart: { type: "ripStart", attacker: "me", victim: "bot1" },
  "ripStaged 1": { type: "ripStaged", attacker: "me", victim: "bot1", stage: 1 },
  "ripStaged 2": { type: "ripStaged", attacker: "me", victim: "bot1", stage: 2 },
  "ripSuccess (me)": { type: "ripSuccess", attacker: "me", victim: "bot1", x: 0, z: -4 },
  "ripSuccess (bots)": { type: "ripSuccess", attacker: "bot2", victim: "bot3", x: 5, z: -3 },
  ripWhiff: { type: "ripWhiff", attacker: "me" },
  dodge: { type: "dodge", id: "me" }, struggle: { type: "struggle", victim: "me" },
  "warn 1": { type: "warn", level: 1, dist: 5, bearing: Math.PI }, "warn 2": { type: "warn", level: 2, dist: 1.5, bearing: Math.PI },
  "warn 0": { type: "warn", level: 0, dist: 9, bearing: 0 },
  "eliminated (me)": { type: "eliminated", id: "me", by: "bot2" }, "eliminated (bot)": { type: "eliminated", id: "bot3", by: "bot2" },
  "eliminated (no killer)": { type: "eliminated", id: "bot4", by: null },
  roundStart: { type: "roundStart" }, roundEnd: { type: "roundEnd", winText: "Jeon So-min wins!", winners: ["bot8"] },
  "caption hype": { type: "caption", text: "SO-MIN SNEAKS!", tone: "hype" }, "caption betray": { type: "caption", text: "BETRAYAL!", tone: "betray" },
};

const dev = document.getElementById("dev")!;
const btn = (label: string, fn: () => void) => { const b = document.createElement("button"); b.textContent = label; b.onclick = () => { audio.unlock(); fn(); }; dev.appendChild(b); };
for (const k in ev) btn(k, () => fire(ev[k]));
btn("MENU", () => void ui.showMenu().then((r) => console.log("mode", r)));
btn("RESULT", () => void ui.showResult("Jeon So-min wins!", { rips: 3, dodges: 5, surviveTime: 141 }).then((r) => console.log(r)));
btn("PAUSE", () => void ui.showPause().then((r) => console.log(r)));
btn("INTRO", () => void ui.intro());
btn("SETTINGS", () => void ui.openSettings());
const slider = (label: string, min: number, max: number, step: number, key: keyof typeof state) => {
  const l = document.createElement("label"); l.textContent = label;
  const i = document.createElement("input"); i.type = "range"; i.min = String(min); i.max = String(max); i.step = String(step); i.value = String(state[key]);
  i.oninput = () => { (state as Record<string, number | boolean>)[key] = +i.value; }; l.appendChild(i); dev.appendChild(l);
};
slider("time", 0, 180, 1, "time"); slider("stamina", 0, 1, 0.01, "stamina"); slider("dodgeCd", 0, 1, 0.01, "dodgeCd"); slider("rip", 0, 1, 0.01, "rip");
slider("dist", 0.5, 8, 0.1, "dist"); slider("bearing", -3.14, 3.14, 0.05, "bearing");
btn("threat on/off", () => { state.threatOn = !state.threatOn; });

// Offline loudness test: renders a worst-case stack through the real bus graph and reports the true peak.
async function peakTest() {
  const sr = 44100, ctx = new OfflineAudioContext(2, sr * 8, sr);
  const e = createEngine(ctx, false), sfx = createSfx(e), music = createMusic(e);
  music.preview(0, 64);
  const t = (s: number) => s;
  void t;
  const at = { x: 2, z: -1 };
  for (let k = 0; k < 8; k++) { sfx.tear(3, at); sfx.yelp(k * 7, at); sfx.footstep(at, true, k % 2 === 0); }
  sfx.roundStart(); sfx.eliminated(true, undefined); sfx.roundEnd();
  for (let b = 0; b < 12; b++) sfx.beat(b * 0.4, 1, 1);
  const buf = await ctx.startRendering();
  let peak = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i])); }
  return { peak, dbfs: 20 * Math.log10(peak) };
}

let last = performance.now();
function frame(now: number) {
  const raw = Math.min(0.1, (now - last) / 1000); last = now;
  const scale = juice.update(raw);
  simT += raw * scale;
  if (params.has("autotime")) state.time = (state.time + raw * scale) % 180;
  const s = snapshot();
  if (state.play) { ui.update(s); }
  audio.update(s);
  const o = juice.cameraOffset();
  cam.position.set(o.x, 1.6 + o.y, 4); cam.rotation.set(0, 0, o.roll);
  const w = innerWidth, h = innerHeight;
  if (canvas.width !== w || canvas.height !== h) { renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  renderer.render(scene, cam);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

Object.assign(window, { __harness: { ui, audio, juice, fire, state, ev, peakTest, settings: { get: getSettings, set: updateSettings }, setPlay: (v: boolean) => { state.play = v; } } });
