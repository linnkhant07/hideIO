// Mall Mission sim: per-floor 2D collision, connectors (stairs/escalators/elevator), rip/LOS, missions, jail, win rules.
// Deterministic, DOM-free, consumes only Map<playerId, Input>.
import { MALL, T } from "./config";
import { getMallLevel } from "./level/index";
import { elevatorPanel } from "./level/mall.geometry";
import type { Connector, ElevatorDef, EscalatorDef, FloorId, Gate, LevelData, StairDef } from "./level/types";
import { angDiff, collide, fwd, hasLOS, wrapAngle } from "./map";
import { getNav, inflatedBoxes, type Nav } from "./nav";
import type { CabState } from "./mallTypes";
import { MISSION_IMPLS, sliceMissions } from "./missions/index";
import { dropItem, itemOf } from "./missions/util";
import { rand, shuffle } from "./rng";
import { makePlayer } from "./player";
import type { Box, GameEvent, Input, Player, World } from "./types";

// ---------- derived runtime (not part of World) ----------
interface RT { stat: Box[][]; statLos: Box[][]; cols: Box[][]; los: Box[][]; nav: Nav; inflated: Record<number, Box[]> }
const rts = new WeakMap<World, RT>();
const box = (r: { x: number; z: number; w: number; d: number }, h: number): Box => ({ x: r.x, z: r.z, w: r.w, d: r.d, h });
export function rtOf(world: World): RT {
  let r = rts.get(world); if (r) return r;
  const lv = world.mall!.level, stat: Box[][] = [[], [], [], [], []], statLos: Box[][] = [[], [], [], [], []];
  for (const s of lv.solids) { stat[s.floor].push(box(s, s.h)); if (s.blocksLOS) statLos[s.floor].push(box(s, s.h)); }
  r = { stat, statLos, cols: stat.map((a) => a.slice()), los: statLos.map((a) => a.slice()), nav: getNav(lv), inflated: inflatedBoxes(lv, 0.42) };
  rts.set(world, r); return r;
}
const elevs = (lv: LevelData) => lv.connectors.filter((c): c is ElevatorDef => c.kind === "elevator");
const cabOf = (w: World, id: string) => w.mall!.cabs.find((c) => c.id === id)!;
const occupants = (w: World, id: string) => w.players.filter((p) => p.cab === id).length;

function gateActive(w: World, g: Gate): boolean {
  if (g.kind === "catcherPen") return w.time < w.mall!.releaseAt;
  if (g.kind === "exit") return w.mall!.outcome !== "escape";
  const def = elevs(w.mall!.level).find((e) => e.id === g.connectorId)!, cab = cabOf(w, def.id);
  return !(cab.floorF === g.floor && gateOpen(cab, def) && occupants(w, def.id) < def.capacity);
}
function gateOpen(cab: CabState, def: ElevatorDef) {
  return cab.phase === "open" || (cab.phase === "opening" && cab.t >= def.openSec * 0.5) || (cab.phase === "closing" && cab.t < def.closeSec - 0.3);
}
export const cabDoors = (w: World, id: string): "open" | "closed" | "moving" => {
  const cab = cabOf(w, id), def = elevs(w.mall!.level).find((e) => e.id === id)!;
  return cab.phase === "moving" ? "moving" : gateOpen(cab, def) ? "open" : "closed";
};
function rebuild(w: World, r: RT) {
  for (let f = 0; f < 5; f++) { r.cols[f] = r.stat[f].slice(); r.los[f] = r.statLos[f].slice(); }
  for (const g of w.mall!.level.gates) if (gateActive(w, g)) { const b = box(g.rect, g.h); r.cols[g.floor].push(b); r.los[g.floor].push(b); }
}

// ---------- effective floor helpers ----------
const connOf = (lv: LevelData, id: string) => lv.connectors.find((c) => c.id === id) as StairDef | EscalatorDef;
const ends = (c: StairDef | EscalatorDef) => (c.kind === "stairs" ? { a: c.a, b: c.b } : { a: c.from, b: c.to });
/** Rip/LOS "same floor" key: a number on a floor, a string while on a connector or in a moving/closed cab. */
export function ripFloor(w: World, p: Player): number | string {
  if (p.conn) return `conn:${p.conn.id}`;
  if (p.cab) { const cab = cabOf(w, p.cab); return cab.phase === "open" || cab.phase === "opening" || cab.phase === "closing" ? Math.round(cab.floorF) : `cab:${p.cab}`; }
  return p.floor;
}
export const playerY = (w: World, p: Player): number => {
  const lv = w.mall!.level;
  if (p.conn) { const e = ends(connOf(lv, p.conn.id)), c = connOf(lv, p.conn.id), t = p.conn.s / (c.kind === "stairs" ? c.length : c.length); return (e.a.floor - 1 + (e.b.floor - e.a.floor) * Math.min(1, Math.max(0, t))) * 5; }
  if (p.cab) return (cabOf(w, p.cab).floorF - 1) * 5;
  return (p.floor - 1) * 5;
};
export const losClear = (w: World, floor: number, ax: number, az: number, bx: number, bz: number) => hasLOS(rtOf(w).los[floor] ?? [], ax, az, bx, bz);

// ---------- creation ----------
export function createMallWorld(names: { id: string; name: string; isBot: boolean }[], seed = 1, opts: { humanRole?: "runner" | "catcher" } = {}): World {
  const level = getMallLevel(), defs = sliceMissions(level);
  const world: World = {
    mode: "mall", timeLimit: MALL.roundTime, revive: false, rng: seed | 0, map: [], bounds: { w: level.bounds.w, d: level.bounds.d }, jail: [level.jail.room.x, level.jail.room.z],
    players: [], time: 0, dropped: [], over: false, winText: "", winners: [], events: [],
  };
  const catcherIdx = new Set(opts.humanRole === "catcher" ? [0, 1, 2] : [1, 2, 3]);
  let ri = 0, ci = 0;
  world.players = names.map((n, i) => {
    const cat = catcherIdx.has(i), sp = cat ? level.spawns.catcher[ci++ % level.spawns.catcher.length] : level.spawns.runner[ri++ % level.spawns.runner.length];
    const p = makePlayer(world, n, sp.x, sp.z);
    p.floor = sp.floor; p.yaw = sp.yaw; p.role = cat ? "chaser" : "hider"; p.team = cat ? 1 : 2; p.speedMul = cat ? MALL.catcherSpeed : MALL.runnerSpeed;
    return p;
  });
  const impls = defs.filter((d) => MISSION_IMPLS[d.kind]);
  const digitsNeeded = Math.min(MALL.digitsMax, impls.reduce((n, d) => n + d.reward.digits, 0));
  world.mall = {
    level, defs: impls, missions: impls.map((d) => ({ id: d.id, status: "locked", progress: 0, holders: [], spotIdx: 0, hopped: false, campT: 0, data: {} })), items: [],
    cabs: elevs(level).map((e) => ({ id: e.id, floorF: e.floors[0], phase: "idle", t: 0, queue: [], target: e.floors[0], dir: 0 })),
    code: Array.from({ length: digitsNeeded }, () => Math.floor(rand(world) * 10)), digits: 0, releaseAt: MALL.releaseAt, roundTime: MALL.roundTime, catchWinAlive: MALL.catchWinAlive,
    exit: { progress: 0, need: MALL.exitHoldSec, holders: [], announced: false }, outcome: null, fx: [], pa: null, paT: 0,
  };
  impls.forEach((d, i) => MISSION_IMPLS[d.kind]!.init(world, d, world.mall!.missions[i]));
  rtOf(world); // build collision lists + nav table now (~0.3 s once) instead of on the first step
  return world;
}

// ---------- rules ----------
export function mallCanRip(w: World, a: Player, v: Player): boolean {
  if (!a.alive || !v.alive || a.id === v.id || v.protectedT > 0 || v.dodgeT > 0 || !v.tagOn) return false;
  if (a.role !== "chaser" || v.role !== "hider") return false;
  const dx = v.x - a.x, dz = v.z - a.z, dist = Math.hypot(dx, dz);
  if (dist > T.ripRange) return false;
  const fa = ripFloor(w, a), fv = ripFloor(w, v);
  if (fa !== fv) return false;
  const jl = w.mall!.level.jail;
  if (a.floor === jl.floor && !a.conn && Math.hypot(a.x - jl.rescue.x, a.z - jl.rescue.z) < MALL.jailNoRipR) return false;
  if (a.conn && v.conn) { const dirT = v.conn.dir; return (a.conn.s - v.conn.s) * dirT < 0; } // attacker behind target along the path
  const toVictimYaw = Math.atan2(-dx, -dz);
  if (angDiff(a.yaw, toVictimYaw) > T.ripFacing) return false;
  if (angDiff(Math.atan2(dx, dz), v.yaw + Math.PI) > T.ripBackCone) return false;
  return typeof fa === "string" && fa.startsWith("cab") ? true : hasLOS(rtOf(w).los[a.floor], a.x, a.z, v.x, v.z);
}
export function mallThreat(w: World, me: Player): { dist: number; bearing: number; level: 1 | 2 } | null {
  if (!me.alive || !me.tagOn || me.role !== "hider") return null;
  let best: { dist: number; bearing: number; level: 1 | 2 } | null = null;
  for (const o of w.players) {
    if (!o.alive || o.role !== "chaser" || ripFloor(w, o) !== ripFloor(w, me)) continue;
    const dx = o.x - me.x, dz = o.z - me.z, dist = Math.hypot(dx, dz);
    if (dist > T.warnRange1 || (best && dist >= best.dist)) continue;
    const yawTo = Math.atan2(-dx, -dz);
    if (angDiff(yawTo, me.yaw + Math.PI) > T.warnArc || !hasLOS(rtOf(w).los[me.floor], me.x, me.z, o.x, o.z)) continue;
    best = { dist, bearing: wrapAngle(yawTo - me.yaw), level: dist < T.warnRange2 ? 2 : 1 };
  }
  return best;
}

export function mallEliminate(w: World, p: Player) {
  if (!p.alive) return;
  dropItem(w, p);
  p.alive = false; p.tagOn = false; p.ripProgress = 0; p.ripTarget = null; p.vx = p.vz = 0; p.dodgeT = 0;
  p.conn = null; p.cab = null; p.interacting = false; p.interactProg = 0; p.boostToken = false; p.boostT = 0;
  const jl = w.mall!.level.jail, idx = (w.players.filter((q) => !q.alive).length - 1) % jl.slots.length, sl = jl.slots[idx];
  p.floor = sl.floor; p.x = sl.x; p.z = sl.z;
  w.mall!.fx.push({ type: "tagged", id: p.id });
}
/** Jailbreak reward: frees ALL jailed runners at the cell door with protection. */
export function freeJailed(w: World) {
  const jl = w.mall!.level.jail;
  w.players.filter((p) => p.role === "hider" && !p.alive).forEach((p, i) => {
    p.alive = true; p.tagOn = true; p.protectedT = MALL.freedProtect; p.floor = jl.floor; p.x = jl.rescue.x - 1 + (i % 2); p.z = jl.rescue.z - 1.5 + i * 0.7;
  });
  w.mall!.fx.push({ type: "jailbreak" });
}

// ---------- elevators ----------
export function callCab(w: World, id: string, floor: number) {
  const cab = cabOf(w, id);
  if (cab.floorF === floor && (cab.phase === "open" || cab.phase === "opening")) { cab.t = cab.phase === "open" ? 0 : cab.t; return; }
  if (cab.floorF === floor && cab.phase === "closing") { cab.phase = "opening"; cab.t = 0; return; }
  if (cab.floorF === floor && (cab.phase === "idle" || cab.phase === "wait")) { cab.phase = "opening"; cab.t = 0; return; }
  if (!cab.queue.includes(floor as FloorId) && cab.target !== floor) cab.queue.push(floor as FloorId);
}
function stepCab(w: World, def: ElevatorDef, cab: CabState, dt: number) {
  const mall = w.mall!;
  cab.t += dt;
  const startOpening = () => { cab.phase = "opening"; cab.t = 0; mall.fx.push({ type: "elevatorDing", id: def.id, floor: Math.round(cab.floorF) as FloorId }); };
  switch (cab.phase) {
    case "idle": case "wait": {
      if (cab.phase === "wait" && cab.t >= 3) { startOpening(); break; }
      if (cab.phase === "idle" && cab.queue.length) {
        const nx = cab.queue.shift()!;
        if (nx === cab.floorF) startOpening(); else { cab.target = nx; cab.dir = Math.sign(nx - cab.floorF); cab.phase = "moving"; cab.t = 0; }
      }
      break;
    }
    case "moving": {
      cab.floorF += (cab.dir * dt) / def.secPerFloor;
      if ((cab.dir > 0 && cab.floorF >= cab.target) || (cab.dir < 0 && cab.floorF <= cab.target)) { cab.floorF = cab.target; startOpening(); }
      for (const p of w.players) if (p.cab === def.id) p.floor = Math.round(cab.floorF) as FloorId;
      break;
    }
    case "opening": if (cab.t >= def.openSec) { cab.phase = "open"; cab.t = 0; } break;
    case "open": if (cab.t >= def.dwellSec) { cab.phase = "closing"; cab.t = 0; } break;
    case "closing":
      if (cab.t >= def.closeSec) { cab.t = 0; cab.phase = cab.queue.length ? "idle" : occupants(w, def.id) > 0 ? "wait" : "idle"; }
      break;
  }
}

// ---------- step ----------
const IDLE: Input = { moveX: 0, moveZ: 0, yaw: 0, sprint: false, rip: false, dodge: false, struggle: false };
const inRect = (r: { x: number; z: number; w: number; d: number }, x: number, z: number) => Math.abs(x - r.x) <= r.w / 2 && Math.abs(z - r.z) <= r.d / 2;
const ripperOf = (w: World, v: Player) => w.players.find((a) => a.alive && a.ripTarget === v.id);
const endRip = (a: Player) => { a.ripProgress = 0; a.ripTarget = null; a.struggleBonus = 0; a.tearStage = 0; };

export function mallStep(world: World, inputs: Map<string, Input>, dt: number) {
  const mall = world.mall!;
  world.events = []; mall.fx = [];
  if (world.over) return;
  const prevTime = world.time;
  world.time += dt;
  if (prevTime < mall.releaseAt && world.time >= mall.releaseAt) mall.fx.push({ type: "released" });
  const rt = rtOf(world), lv = mall.level;
  rebuild(world, rt);
  const inputOf = (p: Player): Input => inputs.get(p.id) ?? { ...IDLE, yaw: p.yaw };
  for (const e of elevs(lv)) stepCab(world, e, cabOf(world, e.id), dt);
  rebuild(world, rt);

  for (const p of world.players) {
    p.protectedT = Math.max(0, p.protectedT - dt); p.dodgeT = Math.max(0, p.dodgeT - dt); p.dodgeCd = Math.max(0, p.dodgeCd - dt);
    p.recoverT = Math.max(0, p.recoverT - dt); p.struggleLock = Math.max(0, p.struggleLock - dt); p.exhaustT = Math.max(0, p.exhaustT - dt);
    p.staminaDelay = Math.max(0, p.staminaDelay - dt); p.ripBuf = Math.max(0, p.ripBuf - dt); p.dodgeBuf = Math.max(0, p.dodgeBuf - dt);
    p.boostT = Math.max(0, p.boostT - dt); p.connCd = Math.max(0, p.connCd - dt);
    const inp = inputOf(p);
    p.tap = inp.interact === true && !p.prevInteract; p.holding = inp.interact === true; p.prevInteract = p.holding;
    const bEdge = inp.boost === true && !p.prevBoost; p.prevBoost = inp.boost === true;
    if (!p.alive) continue;
    p.yaw = inp.yaw;
    if (bEdge && p.boostToken && p.boostT <= 0) { p.boostToken = false; p.boostT = MALL.boostSec; p.stamina = 1; p.exhaustT = 0; }
    if (p.cab && inp.pick) {
      const def = elevs(lv).find((e) => e.id === p.cab)!, f = inp.pick - 1;
      if (def.floors.includes(f as FloorId)) callCab(world, def.id, f);
    }
    move(world, rt, p, inp, dt);
  }

  // soft separation (same floor, not on connectors)
  const live = world.players.filter((p) => p.alive && !p.conn);
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], b = live[j]; if (a.floor !== b.floor) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d < T.radius * 2) {
      const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, push = (T.radius * 2 - d) / 2;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      collide(rt.cols[a.floor], a); collide(rt.cols[b.floor], b);
    }
  }
  for (const it of mall.items) { const c = it.carrier ? world.players.find((p) => p.id === it.carrier) : undefined; if (c) { it.floor = c.floor; it.x = c.x; it.z = c.z; } }

  combat(world, inputOf, dt);

  // interactions + missions
  for (const p of world.players) { p.interacting = false; p.interactProg = 0; }
  for (const e of elevs(lv)) { // hall call panel (tap F)
    const pn = elevatorPanel(e);
    for (const p of world.players) if (p.alive && p.tap && !p.conn && !p.cab && e.floors.includes(p.floor) && Math.hypot(p.x - pn.x, p.z - pn.z) < 1.6) callCab(world, e.id, p.floor);
  }
  mall.missions.forEach((m, i) => {
    const def = mall.defs[i];
    if (m.status === "locked" && world.time >= def.opensAt) { m.status = "open"; mall.fx.push({ type: "missionOpen", id: m.id }); }
    if (m.status === "locked" || m.status === "done") return;
    MISSION_IMPLS[def.kind]!.update(world, def, m, dt);
  });
  exitConsole(world, dt);

  // back-warning (humans only)
  for (const p of world.players) {
    p.warnT = Math.max(0, p.warnT - dt);
    if (p.isBot) continue;
    const th = mallThreat(world, p), level = th ? th.level : 0;
    if (level !== p.warnLevel || (level > 0 && p.warnT <= 0)) {
      p.warnLevel = level; p.warnT = T.warnInterval;
      world.events.push({ type: "warn", attacker: "", victim: p.id, level, dist: th ? th.dist : 0, bearing: th ? th.bearing : 0 });
    }
  }
  checkWin(world);
}

function exitConsole(w: World, dt: number) {
  const mall = w.mall!, s = mall.level.spots.find((q) => q.kind === "exitConsole")!, ex = mall.exit;
  const ready = mall.digits >= mall.code.length;
  const holders = ready ? w.players.filter((p) => p.alive && p.role === "hider" && !p.conn && !p.cab && p.floor === s.floor && p.holding && Math.hypot(p.x - s.x, p.z - s.z) <= MALL.exitR) : [];
  ex.holders = holders.map((p) => p.id);
  if (holders.length) {
    ex.progress += dt;
    for (const p of holders) { p.interacting = true; p.interactProg = Math.min(1, ex.progress / ex.need); }
    if (!ex.announced) { ex.announced = true; mall.fx.push({ type: "pa", text: "THE EXIT IS BEING OPENED", floor: s.floor }); }
  } else { ex.progress = Math.max(0, ex.progress - MALL.exitDecay * dt); if (ex.progress === 0) ex.announced = false; }
}

function finish(w: World, outcome: "escape" | "survive" | "catchers", winners: Player[], text: string) {
  w.over = true; w.mall!.outcome = outcome; w.winners = winners.map((p) => p.id); w.winText = text;
}
function checkWin(w: World) {
  const mall = w.mall!, runners = w.players.filter((p) => p.role === "hider"), catchers = w.players.filter((p) => p.role === "chaser");
  const alive = runners.filter((p) => p.alive).length, tagged = runners.length - alive;
  if (mall.exit.progress >= mall.exit.need) finish(w, "escape", runners, "ESCAPE! The exit is open.");
  else if (alive <= mall.catchWinAlive) finish(w, "catchers", catchers, "The catchers ripped almost every runner!");
  else if (w.time >= mall.roundTime) {
    if (tagged >= MALL.surviveTagged) finish(w, "survive", runners, "Survived, but the code stayed locked.");
    else finish(w, "catchers", catchers, "Time's up. The runners never escaped.");
  }
}

// ---------- movement ----------
function move(world: World, rt: RT, p: Player, inp: Input, dt: number) {
  const lv = world.mall!.level;
  const runner = p.role === "hider";
  const itm = itemOf(world, p.item);
  let spMul = p.speedMul * (p.boostT > 0 ? MALL.boostMul : 1), drain = 1, canSprint = !p.interacting && p.recoverT <= 0;
  if (itm?.kind === "ball") { spMul *= MALL.ballSpeed; drain = MALL.ballDrain; }
  if (itm?.kind === "crate") { spMul *= MALL.crateSpeed; canSprint = false; }
  let mx = inp.moveX, mz = inp.moveZ; const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const f = fwd(p.yaw), rgt = { x: -f.z, z: f.x };
  const dirx = f.x * mz + rgt.x * mx, dirz = f.z * mz + rgt.z * mx;
  const moving = Math.hypot(mx, mz) > 0.01;
  const wantSprint = inp.sprint && moving && p.stamina > 0 && p.exhaustT <= 0 && canSprint;
  const stamina = () => {
    if (wantSprint) { p.stamina -= (dt * drain) / T.sprintTime; p.staminaDelay = T.staminaDelay; if (p.stamina <= 0) { p.stamina = 0; p.exhaustT = T.exhaustT; } }
    else if (p.staminaDelay <= 0) p.stamina = Math.min(1, p.stamina + dt / T.staminaRegenTime);
  };

  if (p.conn) { // 1D movement along a stair / escalator
    const c = connOf(lv, p.conn.id), e = ends(c), px = e.b.x - e.a.x, pz = e.b.z - e.a.z, pl = Math.hypot(px, pz);
    const pd = pl > 0.5 ? { x: px / pl, z: pz / pl } : fwd(e.a.yaw);
    const fc = dirx * pd.x + dirz * pd.z;
    const base = c.kind === "stairs" ? (wantSprint ? T.sprintSpeed * MALL.stairSprint : T.walkSpeed * MALL.stairWalk) : (wantSprint ? T.sprintSpeed : T.walkSpeed);
    const ds = (fc * base * spMul + (c.kind === "escalator" ? c.belt : 0)) * dt;
    stamina(); p.dodgeBuf = 0; p.vx = p.vz = 0;
    p.conn.s += ds; if (ds > 1e-4) p.conn.dir = 1; else if (ds < -1e-4) p.conn.dir = -1;
    const L = c.length;
    if (p.conn.s >= L || p.conn.s <= 0) { // leave onto a landing
      const end = p.conn.s >= L ? e.b : e.a;
      p.x = end.x; p.z = end.z; p.floor = end.floor; p.conn = null; p.connCd = 0.4; if (runner) p.protectedT = MALL.protectAfterConn;
      return;
    }
    const t = p.conn.s / L;
    p.x = e.a.x + (e.b.x - e.a.x) * t; p.z = e.a.z + (e.b.z - e.a.z) * t; p.floor = t < 0.5 ? e.a.floor : e.b.floor;
    return;
  }

  // dodge (runners only)
  const dodgeEdge = inp.dodge && !p.prevDodge; p.prevDodge = inp.dodge;
  if (runner && dodgeEdge && !(inp.struggle && ripperOf(world, p))) p.dodgeBuf = T.inputBuffer;
  if (runner && !p.cab && p.dodgeBuf > 0 && p.dodgeCd <= 0 && p.dodgeT <= 0 && p.recoverT <= 0) {
    const dl = Math.hypot(dirx, dirz);
    p.dodgeDx = dl > 0.01 ? dirx / dl : f.x; p.dodgeDz = dl > 0.01 ? dirz / dl : f.z;
    p.dodgeT = T.dodgeTime; p.dodgeCd = T.dodgeCd; p.dodgeBuf = 0; p.stats.dodges++;
    world.events.push({ type: "dodge", attacker: p.id, victim: p.id });
  }
  if (p.dodgeT > 0) { p.vx = p.dodgeDx * T.dodgeSpeed; p.vz = p.dodgeDz * T.dodgeSpeed; }
  else {
    const sp = (wantSprint ? T.sprintSpeed : T.walkSpeed) * spMul * (p.recoverT > 0 ? T.recoverSpeedMul : 1);
    const tx = dirx * sp, tz = dirz * sp;
    const rate = (Math.hypot(tx, tz) > Math.hypot(p.vx, p.vz) ? T.sprintSpeed / T.accelT : T.sprintSpeed / T.decelT) * dt;
    const ex = tx - p.vx, ez = tz - p.vz, el = Math.hypot(ex, ez);
    if (el <= rate) { p.vx = tx; p.vz = tz; } else { p.vx += (ex / el) * rate; p.vz += (ez / el) * rate; }
    stamina();
  }
  const cols = rt.cols[p.floor], hw = lv.bounds.w / 2 - T.radius, hd = lv.bounds.d / 2 - T.radius;
  const n = Math.max(1, Math.ceil((Math.hypot(p.vx, p.vz) * dt) / 0.2)), h = dt / n;
  for (let k = 0; k < n; k++) {
    const bx = p.x + p.vx * h, bz = p.z + p.vz * h;
    p.x = bx; p.z = bz; collide(cols, p);
    p.x = Math.max(-hw, Math.min(hw, p.x)); p.z = Math.max(-hd, Math.min(hd, p.z));
    const qx = p.x - bx, qz = p.z - bz, ql = Math.hypot(qx, qz);
    if (ql > 1e-6) { const nx = qx / ql, nz = qz / ql, dot = p.vx * nx + p.vz * nz; if (dot < 0) { p.vx -= dot * nx; p.vz -= dot * nz; } }
  }

  // elevator boarding / leaving
  if (p.cab) {
    const def = elevs(lv).find((e) => e.id === p.cab)!;
    if (!inRect(def.shaft, p.x, p.z)) { p.cab = null; if (runner) p.protectedT = MALL.protectAfterConn; p.connCd = 0.4; }
  } else {
    for (const def of elevs(lv)) {
      const cab = cabOf(world, def.id);
      if (cab.floorF === p.floor && gateOpen(cab, def) && inRect({ ...def.shaft, w: def.shaft.w - 0.8, d: def.shaft.d - 0.8 }, p.x, p.z) && occupants(world, def.id) < def.capacity) { p.cab = def.id; break; }
    }
    // stairs / escalators: walk into a landing disc moving toward the connector
    const sp = Math.hypot(p.vx, p.vz);
    if (!p.cab && p.connCd <= 0 && sp > 1) {
      for (const c of lv.connectors) {
        if (c.kind === "elevator") continue;
        const e = ends(c), px = e.b.x - e.a.x, pz = e.b.z - e.a.z, pl = Math.hypot(px, pz), pd = pl > 0.5 ? { x: px / pl, z: pz / pl } : fwd(e.a.yaw);
        const cand: [typeof e.a, number][] = c.kind === "stairs" ? [[e.a, 1], [e.b, -1]] : [[e.a, 1]];
        for (const [l, sg] of cand) {
          if (l.floor !== p.floor || Math.hypot(p.x - l.x, p.z - l.z) > MALL.connR) continue;
          if ((p.vx * pd.x + p.vz * pd.z) * sg / sp <= MALL.connDot) continue;
          p.conn = { id: c.id, s: sg === 1 ? 0 : c.length, dir: sg === 1 ? 1 : -1 }; p.x = l.x; p.z = l.z; p.vx = p.vz = 0; break;
        }
        if (p.conn) break;
      }
    }
  }
}

// ---------- rip / struggle ----------
function combat(world: World, inputOf: (p: Player) => Input, dt: number) {
  const live = world.players.filter((p) => p.alive);
  for (const v of live) {
    const inp = inputOf(v), edge = inp.struggle && !v.prevStruggle; v.prevStruggle = inp.struggle;
    if (!edge || v.struggleLock > 0) continue;
    const att = ripperOf(world, v); if (!att) continue;
    const back = Math.min(T.struggleBack, T.struggleCap - att.struggleBonus);
    if (back <= 1e-9) continue;
    att.ripProgress = Math.max(0, att.ripProgress - back); att.struggleBonus += back;
    v.struggleLock = T.struggleLock; v.stats.struggles++;
    world.events.push({ type: "struggle", attacker: att.id, victim: v.id, x: v.x, z: v.z, floor: v.floor });
  }
  const ev = (type: GameEvent["type"], a: Player, v: Player, extra: Partial<GameEvent> = {}) => world.events.push({ type, attacker: a.id, victim: v.id, x: v.x, z: v.z, floor: v.floor, ...extra });
  for (const a of world.players) {
    if (!a.alive) continue;
    const inp = inputOf(a), edge = inp.rip && !a.prevRip; a.prevRip = inp.rip;
    if (edge && a.recoverT <= 0 && a.dodgeT <= 0) { a.ripBuf = T.inputBuffer; a.ripArmed = true; }
    if (a.recoverT > 0 || a.dodgeT > 0 || a.role !== "chaser") { endRip(a); continue; }
    let target: Player | null = null;
    if (inp.rip || a.ripBuf > 0) {
      let best = 1e9;
      for (const v of world.players) if (mallCanRip(world, a, v)) { const d = Math.hypot(v.x - a.x, v.z - a.z); if (d < best) { best = d; target = v; } }
    }
    if (target) {
      a.ripArmed = false;
      if (a.ripTarget !== target.id) { endRip(a); a.ripTarget = target.id; ev("ripStart", a, target); }
      a.ripProgress += dt;
      const tear = a.ripProgress / T.ripTime;
      if (a.tearStage < 1 && tear >= T.tearStage1 && tear < 1) { a.tearStage = 1; ev("ripStaged", a, target, { stage: 1 }); }
      if (a.tearStage < 2 && tear >= T.tearStage2 && tear < 1) { a.tearStage = 2; ev("ripStaged", a, target, { stage: 2 }); }
      if (a.ripProgress >= T.ripTime) { endRip(a); a.stats.rips++; ev("rip", a, target); mallEliminate(world, target); }
    } else {
      const prev = a.ripTarget ? world.players.find((q) => q.id === a.ripTarget) : undefined;
      const lost = !!prev && a.ripProgress > 0 && inp.rip && prev.alive && prev.tagOn;
      endRip(a);
      if (lost || (a.ripArmed && a.ripBuf <= 0)) { a.recoverT = T.recoverT; a.ripArmed = false; a.ripBuf = 0; a.stats.whiffs++; world.events.push({ type: "ripWhiff", attacker: a.id, victim: a.id }); }
    }
  }
  for (const p of world.players) p.tearProgress = 0;
  for (const a of world.players) {
    const v = a.alive && a.ripTarget ? world.players.find((q) => q.id === a.ripTarget) : undefined;
    if (v) v.tearProgress = Math.max(v.tearProgress, Math.min(1, a.ripProgress / T.ripTime));
  }
}

export { shuffle };
export type { Connector };
