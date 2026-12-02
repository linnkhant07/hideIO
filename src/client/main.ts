import * as THREE from "three";
import { createWorld, step, botInput, T, MODES, MODE_ORDER, type Input, type World, type Player, type Mode } from "../shared/game";

const NAMES = ["Yoo Jae-suk", "Kim Jong-kook", "Haha", "Song Ji-hyo", "Ji Suk-jin", "Lee Kwang-soo", "Gary", "Jeon So-min", "Yang Se-chan"];
const COLORS = [0xf39c12, 0x9b59b6, 0x1abc9c, 0xe67e22, 0xec407a, 0x8d6e63, 0x607d8b, 0x7cb342, 0x5c6bc0, 0xd4a017];
const $ = (id: string) => document.getElementById(id)!;
const ME = "me";

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfd8e3);
scene.fog = new THREE.Fog(0xcfd8e3, 25, 70);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 120);
addEventListener("resize", () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(10, 25, 8); sun.castShadow = true;
sun.shadow.camera.left = -30; sun.shadow.camera.right = 30; sun.shadow.camera.top = 25; sun.shadow.camera.bottom = -25; sun.shadow.mapSize.set(2048, 2048);
scene.add(sun);

function nameTexture(text: string) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 128; const g = c.getContext("2d")!;
  g.fillStyle = "#ffd400"; g.fillRect(0, 0, 256, 128); g.strokeStyle = "#222"; g.lineWidth = 8; g.strokeRect(4, 4, 248, 120);
  g.fillStyle = "#111"; g.font = "bold 34px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  const words = text.split(" "); g.fillText(words[0], 128, words[1] ? 45 : 64); if (words[1]) g.fillText(words[1], 128, 86);
  return new THREE.CanvasTexture(c);
}

type Avatar = { group: THREE.Group; tag: THREE.Mesh; mat: THREE.MeshStandardMaterial; baseColor: number };
let world: World;
let mode: Mode = "ffa";
let avatars = new Map<string, Avatar>();
let droppedMeshes = new Map<string, THREE.Mesh>();
let mapGroup: THREE.Group | null = null;
let rips = 0, logLines: string[] = [];
let ended = false;

function build(m: Mode) {
  mode = m;
  if (mapGroup) scene.remove(mapGroup);
  for (const a of avatars.values()) scene.remove(a.group);
  for (const d of droppedMeshes.values()) scene.remove(d);
  avatars = new Map(); droppedMeshes = new Map();
  const names = [{ id: ME, name: "YOU", isBot: false }, ...NAMES.map((n, i) => ({ id: "bot" + i, name: n, isBot: true }))];
  world = createWorld(m, names);
  mapGroup = new THREE.Group(); scene.add(mapGroup);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(world.bounds.w, world.bounds.d), new THREE.MeshStandardMaterial({ color: 0xe8e2d4 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; mapGroup.add(floor);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(world.bounds.w, world.bounds.d), new THREE.MeshBasicMaterial({ color: 0xf4f4f4, side: THREE.BackSide }));
  ceiling.rotation.x = -Math.PI / 2; ceiling.position.y = 3; mapGroup.add(ceiling);
  for (const b of world.map) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), new THREE.MeshStandardMaterial({ color: b.h > 2.5 ? 0xb9c4d0 : 0xc0864a }));
    mesh.position.set(b.x, b.h / 2, b.z); mesh.castShadow = mesh.receiveShadow = true; mapGroup.add(mesh);
  }
  const jl = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), new THREE.MeshBasicMaterial({ color: 0x884444 }));
  jl.rotation.x = -Math.PI / 2; jl.position.set(world.jail[0], 0.02, world.jail[1]); mapGroup.add(jl);
  world.players.forEach((p, i) => {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: COLORS[i % COLORS.length] });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.9, 4, 12), mat); body.position.y = 0.8; body.castShadow = true; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshStandardMaterial({ color: 0xf1c9a5 })); head.position.y = 1.55; g.add(head);
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.2), new THREE.MeshBasicMaterial({ map: nameTexture(p.name), side: THREE.DoubleSide }));
    tag.position.set(0, 1.0, 0.31); g.add(tag); // back = +Z in local space (forward is -Z)
    scene.add(g); avatars.set(p.id, { group: g, tag, mat, baseColor: COLORS[i % COLORS.length] });
  });
  rips = 0; logLines = []; $("log").textContent = ""; ended = false;
}

// ---- menus ----
function showMenu(title = "이름표 떼기 · NAME TAG RIPPING", sub = "Rip the name tag off everyone's <u>back</u>. Protect yours — you can't see it.") {
  $("msg").style.display = "flex";
  $("msg").innerHTML = `<h1>${title}</h1><p>${sub}</p><p>WASD move · Shift sprint · Mouse look · <b>hold E / click</b> to rip · hold Q look behind<br>Get behind a player, face them, and hold E.</p>`;
  for (const m of MODE_ORDER) {
    const b = document.createElement("button"); b.className = "mode";
    b.innerHTML = `${MODES[m].name} <small>${MODES[m].ref} — ${MODES[m].blurb}</small>`;
    b.addEventListener("click", () => startMode(m)); $("msg").appendChild(b);
  }
}
function startMode(m: Mode) { build(m); $("msg").style.display = "none"; renderer.domElement.requestPointerLock(); }
function showPause() {
  $("msg").style.display = "flex";
  $("msg").innerHTML = `<h1>Paused</h1><p>${MODES[mode].name}</p>`;
  const r = document.createElement("button"); r.textContent = "Resume"; r.addEventListener("click", () => { $("msg").style.display = "none"; renderer.domElement.requestPointerLock(); });
  const c = document.createElement("button"); c.textContent = "Change mode"; c.addEventListener("click", () => showMenu());
  $("msg").append(r, c);
}
function showEnd(text: string) {
  $("msg").style.display = "flex";
  $("msg").innerHTML = `<h1>${text}</h1><p>${MODES[mode].name}</p>`;
  const r = document.createElement("button"); r.textContent = "Play again"; r.addEventListener("click", () => startMode(mode));
  const c = document.createElement("button"); c.textContent = "Change mode"; c.addEventListener("click", () => showMenu());
  $("msg").append(r, c);
}

// ---- input ----
const keys = new Set<string>();
let yaw = 0, pitch = 0, mouseDown = false, running = false, lookBack = false, spectateIdx = 0;
addEventListener("keydown", (e) => { keys.add(e.code); if (e.code === "KeyQ") lookBack = true; if (e.code === "Space") spectateIdx++; });
addEventListener("keyup", (e) => { keys.delete(e.code); if (e.code === "KeyQ") lookBack = false; });
addEventListener("mousedown", () => { mouseDown = true; });
addEventListener("mouseup", () => { mouseDown = false; });
addEventListener("mousemove", (e) => {
  if (document.pointerLockElement !== renderer.domElement) return;
  yaw -= e.movementX * 0.0022; pitch = Math.max(-1.3, Math.min(1.3, pitch - e.movementY * 0.0022));
});
document.addEventListener("pointerlockchange", () => {
  running = document.pointerLockElement === renderer.domElement;
  if (!running && !world.over && $("msg").style.display === "none") showPause();
});
function humanInput(): Input {
  const k = (c: string) => (keys.has(c) ? 1 : 0);
  return { moveX: k("KeyD") - k("KeyA"), moveZ: k("KeyW") - k("KeyS"), yaw, sprint: keys.has("ShiftLeft") || keys.has("ShiftRight"), rip: keys.has("KeyE") || mouseDown };
}
function say(s: string) { logLines.push(s); if (logLines.length > 6) logLines.shift(); $("log").textContent = logLines.join("\n"); }
const nameOf = (id: string) => world.players.find((p) => p.id === id)!.name;

function roleLine(me: Player): string {
  const carry = me.carry ? `  ·  Carrying ${nameOf(me.carry)}'s tag → run into the JAIL (red room)!` : "";
  switch (mode) {
    case "oneSided": return (me.role === "chaser" ? "CHASER — can't be ripped" : "HIDER — survive! Chasers are red") + "";
    case "oneVsAll": return "You are the lone CHASER — rip all hiders (you're a bit faster)";
    case "teams": return `Team ${me.team === 1 ? "RED" : "BLUE"} — don't rip teammates!${carry}`;
    case "zombie": return me.role === "zombie" ? "You're a ZOMBIE — convert humans" : "HUMAN — rip the dark-green PARENT zombie's back!";
    case "spy": return me.role === "spy" ? "You are the SPY — be the last tag standing" : "Innocent — one player is the SPY. Rip the spy!";
    case "specials": return me.tagType === "double" ? "Your tag is DOUBLE (2 lives)" : me.tagType === "trap" ? "Your tag is a TRAP — whoever rips it is out!" : "Your tag is normal. Others may be DOUBLE or TRAPS...";
    default: return "Protect your back!";
  }
}
function tint(p: Player, a: Avatar) {
  let c = a.baseColor;
  if (mode === "teams") c = p.team === 1 ? 0xe74c3c : 0x3498db;
  else if (mode === "oneSided" || mode === "oneVsAll") c = p.role === "chaser" ? 0xd32f2f : a.baseColor;
  else if (mode === "zombie") c = p.role === "parent" ? 0x1b5e20 : p.role === "zombie" ? 0x66bb6a : a.baseColor;
  a.mat.color.setHex(c);
  a.group.scale.setScalar(p.role === "parent" ? 1.2 : 1);
}

showMenu();
build("ffa");
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (running && !world.over) {
    const inputs = new Map<string, Input>();
    for (const p of world.players) if (p.alive) inputs.set(p.id, p.id === ME ? humanInput() : botInput(world, p, dt));
    step(world, inputs, dt);
    for (const ev of world.events) {
      const A = nameOf(ev.attacker), V = nameOf(ev.victim);
      if (ev.type === "rip") say(`${A} ripped ${V}'s tag!`);
      if (ev.type === "damage") say(`${A} tore ${V}'s DOUBLE tag halfway!`);
      if (ev.type === "trap") say(`${A} ripped a TRAP tag from ${V} and is out!`);
      if (ev.type === "friendly") say(`${A} ripped a teammate's tag — ${A} is out!`);
      if (ev.type === "convert") say(`${A} turned ${V} into a zombie!`);
      if (ev.type === "pickup") say(`${A} picked up ${V}'s torn tag`);
      if (ev.type === "revive") say(`${A} revived ${V}!`);
      if (ev.attacker === ME && (ev.type === "rip" || ev.type === "convert")) rips++;
    }
  }
  const me = world.players.find((p) => p.id === ME)!;
  for (const p of world.players) {
    const a = avatars.get(p.id)!;
    a.group.position.set(p.x, 0, p.z); a.group.rotation.y = p.yaw; a.tag.visible = p.tagOn; tint(p, a);
  }
  // dropped tags on the floor
  const seen = new Set<string>();
  for (const d of world.dropped) {
    seen.add(d.owner);
    let m = droppedMeshes.get(d.owner);
    if (!m) { m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), new THREE.MeshBasicMaterial({ map: nameTexture(nameOf(d.owner)), side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; scene.add(m); droppedMeshes.set(d.owner, m); }
    m.position.set(d.x, 0.05 + Math.sin(now / 200) * 0.03, d.z);
  }
  for (const [k, m] of droppedMeshes) if (!seen.has(k)) { scene.remove(m); droppedMeshes.delete(k); }
  let focus: Player = me;
  if (!me.alive) {
    const alive = world.players.filter((p) => p.alive);
    if (alive.length) { spectateIdx %= alive.length; focus = alive[spectateIdx]; }
  }
  avatars.get(ME)!.group.visible = focus.id !== ME;
  camera.position.set(focus.x, 1.55, focus.z);
  camera.rotation.set(focus.id === ME ? pitch : 0, (focus.id === ME ? yaw : focus.yaw) + (lookBack && me.alive ? Math.PI : 0), 0, "YXZ");
  // HUD
  const alive = world.players.filter((p) => p.alive).length;
  const left = world.timeLimit !== null ? `  ·  ⏱ ${Math.max(0, Math.ceil(world.timeLimit - world.time))}s` : "";
  $("top").innerHTML = world.over ? world.winText
    : `${MODES[mode].name}${left}  ·  Tags left: ${alive}/${world.players.length}  ·  Your rips: ${rips}<br><small>${me.alive ? roleLine(me) : "You're out — jailed. Spectating (Space: next player)"}</small>`;
  const ring = $("ring"); ring.style.opacity = me.ripProgress > 0 ? "1" : "0"; ring.style.setProperty("--p", `${Math.min(100, (me.ripProgress / T.ripTime) * 100)}%`);
  if (world.over && !ended) {
    ended = true; document.exitPointerLock();
    showEnd(`${world.winners.includes(ME) ? "🏆 YOU WIN — " : ""}${world.winText}`);
  }
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
