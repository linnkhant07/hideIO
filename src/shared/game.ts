// Pure game logic. No DOM, no three.js — runs on client now, server later.

export const T = {
  radius: 0.4,
  walkSpeed: 4.2,
  sprintSpeed: 6.4,
  ripRange: 1.4, // ASSUMED
  ripBackCone: (60 * Math.PI) / 180, // attacker must be within this angle of target's back
  ripFacing: (40 * Math.PI) / 180, // attacker must face target
  ripTime: 0.35, // ASSUMED: short grab so a turn-around can save you
  botSightRange: 14,
  botFleeRange: 5,
  reviveProtect: 3,
};

export type Mode = "ffa" | "oneSided" | "oneVsAll" | "teams" | "zombie" | "spy" | "specials";
export const MODE_ORDER: Mode[] = ["ffa", "oneSided", "oneVsAll", "teams", "zombie", "spy", "specials"];
export const MODES: Record<Mode, { name: string; ref: string; blurb: string; timeLimit: number | null }> = {
  ffa: { name: "Free-for-all", ref: "Ep 42 / 175 / 195", blurb: "Everyone for themselves. Last tag standing wins (6 min limit).", timeLimit: 360 },
  oneSided: { name: "One-sided chasers", ref: "일방룰", blurb: "3 chasers can't be ripped. You're a hider: survive until time runs out.", timeLimit: 150 },
  oneVsAll: { name: "1 vs All", ref: "Ep 19", blurb: "You are the lone chaser. Rip all 9 hiders before time runs out.", timeLimit: 300 },
  teams: { name: "Team battle + revive", ref: "Ep 84 team-kill", blurb: "Red vs Blue. Ripping a teammate knocks YOU out. Carry a teammate's torn tag to the jail to revive them.", timeLimit: 240 },
  zombie: { name: "Zombie parent", ref: "Ep 98", blurb: "Zombies convert humans by ripping tags. Humans win only by ripping the parent zombie's tag.", timeLimit: 180 },
  spy: { name: "Spy", ref: "Ep 60 / 140 / 265", blurb: "One hidden spy. Spy wins by being last with a tag; everyone else must rip the spy.", timeLimit: 300 },
  specials: { name: "Special tags", ref: "Baidu wiki / 2016 strategy race", blurb: "Free-for-all, but some tags are secretly DOUBLE (2 rips) or TRAPS (ripper is out).", timeLimit: 360 },
};

export type Role = "none" | "chaser" | "hider" | "human" | "zombie" | "parent" | "spy" | "innocent";
export type TagType = "normal" | "double" | "trap";

export interface Box { x: number; z: number; w: number; d: number; h: number } // center-based, XZ footprint
export interface Player {
  id: string; name: string; isBot: boolean;
  x: number; z: number; yaw: number;
  alive: boolean; ripProgress: number; ripTarget: string | null;
  team: number; role: Role; lives: number; tagType: TagType; tagOn: boolean;
  carry: string | null; protectedT: number; speedMul: number; suspect: string | null;
  // bot brain
  goalX: number; goalZ: number; thinkT: number; skill: number;
}
export interface Input { moveX: number; moveZ: number; yaw: number; sprint: boolean; rip: boolean } // moveZ>0 = forward
export interface Dropped { owner: string; x: number; z: number }
export interface World {
  mode: Mode; timeLimit: number | null; revive: boolean;
  map: Box[]; bounds: { w: number; d: number }; jail: [number, number];
  players: Player[]; time: number; dropped: Dropped[];
  over: boolean; winText: string; winners: string[]; events: GameEvent[];
}
export type GameEvent = { type: "rip" | "damage" | "trap" | "friendly" | "convert" | "pickup" | "revive"; attacker: string; victim: string };

// yaw 0 looks toward -Z (three.js camera convention)
export const fwd = (yaw: number) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });
const angDiff = (a: number, b: number) => {
  let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d);
};
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

/** Department-store-ish arena: outer walls, shelf aisles, pillars, jail room with a door. */
export function makeMap() {
  const W = 44, D = 32, h = 3, t = 0.5;
  const map: Box[] = [
    { x: 0, z: -D / 2, w: W, d: t, h }, { x: 0, z: D / 2, w: W, d: t, h },
    { x: -W / 2, z: 0, w: t, d: D, h }, { x: W / 2, z: 0, w: t, d: D, h },
  ];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) map.push({ x: -13 + c * 8.5, z: -7 + r * 7, w: 5.5, d: 1.2, h: 2 });
  for (const [px, pz] of [[-17, 12], [-6, 12], [6, 12], [17, 12], [-17, -12]]) map.push({ x: px, z: pz, w: 1.2, d: 1.2, h });
  const jx = 18, jz = -12;
  map.push({ x: jx, z: jz - 3, w: 6, d: 0.4, h }, { x: jx - 3, z: jz, w: 0.4, d: 6, h }, { x: jx + 3, z: jz, w: 0.4, d: 6, h });
  map.push({ x: jx - 2, z: jz + 3, w: 2, d: 0.4, h }, { x: jx + 2, z: jz + 3, w: 2, d: 0.4, h }); // 2m door on the south wall
  const spawns: [number, number][] = [[-19, 14], [-8, 14], [4, 14], [14, 14], [-19, 0], [19, 2], [-19, -13], [-4, -13], [6, -13], [-10, 3]];
  return { map, bounds: { w: W, d: D }, spawns, jail: [jx, jz] as [number, number] };
}

export function createWorld(mode: Mode, names: { id: string; name: string; isBot: boolean }[]): World {
  const m = makeMap();
  const players: Player[] = names.map((n, i) => {
    const [x, z] = m.spawns[i % m.spawns.length];
    return {
      id: n.id, name: n.name, isBot: n.isBot, x, z, yaw: Math.random() * Math.PI * 2, alive: true, ripProgress: 0, ripTarget: null,
      team: 0, role: "none", lives: 1, tagType: "normal", tagOn: true, carry: null, protectedT: 0, speedMul: 1, suspect: null,
      goalX: x, goalZ: z, thinkT: 0, skill: 0.75 + Math.random() * 0.7,
    };
  });
  const bots = players.slice(1);
  switch (mode) {
    case "oneSided": // chasers = team 1 (3 bots), hiders = team 2 (you + rest)
      players.forEach((p, i) => { const ch = i >= 1 && i <= 3; p.role = ch ? "chaser" : "hider"; p.team = ch ? 1 : 2; if (!ch) p.speedMul = 1.08; });
      break;
    case "oneVsAll": // you chase
      players.forEach((p, i) => { p.role = i === 0 ? "chaser" : "hider"; p.team = i === 0 ? 1 : 2; });
      players[0].speedMul = 1.12; players.forEach((p, i) => { if (i) p.speedMul = 1.05; });
      break;
    case "teams":
      players.forEach((p, i) => { p.team = (i % 2) + 1; });
      break;
    case "zombie": {
      const parent = pick(bots);
      players.forEach((p) => { p.role = p === parent ? "parent" : "human"; p.team = p === parent ? 2 : 1; });
      break;
    }
    case "spy": {
      const spy = Math.random() < 0.5 ? players[0] : pick(bots);
      players.forEach((p) => { p.role = p === spy ? "spy" : "innocent"; p.team = p === spy ? 2 : 1; });
      break;
    }
    case "specials": {
      const idx = players.map((_, i) => i).sort(() => Math.random() - 0.5);
      idx.slice(0, 2).forEach((i) => { players[i].tagType = "double"; players[i].lives = 2; });
      idx.slice(2, 4).forEach((i) => { players[i].tagType = "trap"; });
      break;
    }
    default: break;
  }
  return {
    mode, timeLimit: MODES[mode].timeLimit, revive: mode === "teams", map: m.map, bounds: m.bounds, jail: m.jail,
    players, time: 0, dropped: [], over: false, winText: "", winners: [], events: [],
  };
}

/** Push a circle out of all boxes. Mutates p. */
export function collide(map: Box[], p: { x: number; z: number }, r = T.radius) {
  for (const b of map) {
    const nx = Math.max(b.x - b.w / 2, Math.min(p.x, b.x + b.w / 2));
    const nz = Math.max(b.z - b.d / 2, Math.min(p.z, b.z + b.d / 2));
    const dx = p.x - nx, dz = p.z - nz; const d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = nx + (dx / d) * r; p.z = nz + (dz / d) * r; }
      else {
        const ox = b.w / 2 - Math.abs(p.x - b.x), oz = b.d / 2 - Math.abs(p.z - b.z);
        if (ox < oz) p.x += (p.x >= b.x ? 1 : -1) * (ox + r); else p.z += (p.z >= b.z ? 1 : -1) * (oz + r);
      }
    }
  }
}

/** 2D segment vs boxes: true if line of sight is clear. */
export function hasLOS(map: Box[], ax: number, az: number, bx: number, bz: number): boolean {
  for (const b of map) {
    const minX = b.x - b.w / 2, maxX = b.x + b.w / 2, minZ = b.z - b.d / 2, maxZ = b.z + b.d / 2;
    let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
    for (const [p, q] of [[-dx, ax - minX], [dx, maxX - ax], [-dz, az - minZ], [dz, maxZ - az]] as const) {
      if (Math.abs(p) < 1e-9) { if (q < 0) { t0 = 2; break; } }
      else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); }
    }
    if (t0 <= t1) return false;
  }
  return true;
}

/** Mode rule: may `a` rip `v`? "friendly" = allowed but punished (team-kill). */
export function mayRip(world: World, a: Player, v: Player): "ok" | "friendly" | "no" {
  switch (world.mode) {
    case "oneSided": case "oneVsAll": return a.role === "chaser" && v.role === "hider" ? "ok" : "no";
    case "teams": return a.team === v.team ? "friendly" : "ok";
    case "zombie":
      if (a.role === "zombie" || a.role === "parent") return v.role === "human" ? "ok" : "no";
      if (a.role === "human") return v.role === "parent" ? "ok" : "no";
      return "no";
    default: return "ok";
  }
}

/** Can `a` currently rip `v`'s tag? (tag is on v's back) */
export function canRip(world: World, a: Player, v: Player): boolean {
  if (!a.alive || !v.alive || a.id === v.id || v.protectedT > 0 || !v.tagOn) return false;
  if (mayRip(world, a, v) === "no") return false;
  const dx = v.x - a.x, dz = v.z - a.z; const dist = Math.hypot(dx, dz);
  if (dist > T.ripRange) return false;
  const toVictimYaw = Math.atan2(-dx, -dz);
  if (angDiff(a.yaw, toVictimYaw) > T.ripFacing) return false;
  const toAttackerYaw = Math.atan2(dx, dz);
  if (angDiff(toAttackerYaw, v.yaw + Math.PI) > T.ripBackCone) return false;
  return hasLOS(world.map, a.x, a.z, v.x, v.z);
}

function eliminate(world: World, p: Player) {
  if (!p.alive) return;
  if (world.revive) world.dropped.push({ owner: p.id, x: p.x, z: p.z });
  if (p.carry) { world.dropped.push({ owner: p.carry, x: p.x, z: p.z }); p.carry = null; }
  p.alive = false; p.tagOn = false; p.ripProgress = 0; p.ripTarget = null;
  const idx = (world.players.filter((q) => !q.alive).length - 1) % 9;
  p.x = world.jail[0] - 1.5 + (idx % 3) * 1.5; p.z = world.jail[1] - 1.5 + Math.floor(idx / 3) * 1.5;
}

function resolveRip(world: World, a: Player, v: Player) {
  const ev = (type: GameEvent["type"]) => world.events.push({ type, attacker: a.id, victim: v.id });
  if (mayRip(world, a, v) === "friendly") { eliminate(world, a); ev("friendly"); return; } // team-kill penalty (Ep 84)
  if (v.tagType === "trap") { v.tagType = "normal"; eliminate(world, a); ev("trap"); return; }
  if (v.lives > 1) { v.lives--; v.protectedT = 1; ev("damage"); return; }
  if (world.mode === "zombie") { v.role = "zombie"; v.team = 2; v.tagOn = false; ev("convert"); return; }
  eliminate(world, v); ev("rip");
}

function finish(world: World, winners: Player[], text: string) { world.over = true; world.winners = winners.map((p) => p.id); world.winText = text; }

function checkWin(world: World) {
  const P = world.players, alive = P.filter((p) => p.alive);
  const side = (t: number) => P.filter((p) => p.team === t);
  const timeUp = world.timeLimit !== null && world.time >= world.timeLimit;
  switch (world.mode) {
    case "ffa": case "specials":
      if (alive.length <= 1) finish(world, alive, alive[0] ? `${alive[0].name} is the last tag standing!` : "Nobody wins!");
      else if (timeUp) finish(world, alive, `Time's up — ${alive.length} tags survived!`);
      break;
    case "oneSided": case "oneVsAll":
      if (!alive.some((p) => p.role === "hider")) finish(world, side(1), "Chasers ripped every hider!");
      else if (timeUp) finish(world, side(2), "Time's up — the hiders survived!");
      break;
    case "teams": {
      const ta = [1, 2].filter((t) => alive.some((p) => p.team === t));
      if (ta.length <= 1) finish(world, ta.length ? side(ta[0]) : [], ta.length ? `Team ${ta[0] === 1 ? "RED" : "BLUE"} wins!` : "Draw!");
      else if (timeUp) {
        const c1 = alive.filter((p) => p.team === 1).length, c2 = alive.filter((p) => p.team === 2).length;
        if (c1 === c2) finish(world, [], "Time's up — draw!"); else { const t = c1 > c2 ? 1 : 2; finish(world, side(t), `Time's up — Team ${t === 1 ? "RED" : "BLUE"} has more tags!`); }
      }
      break;
    }
    case "zombie":
      if (!P.some((p) => p.role === "parent" && p.alive)) finish(world, P.filter((p) => p.role === "human" || (p.team === 1)), "Humans ripped the parent zombie's tag!");
      else if (!alive.some((p) => p.role === "human")) finish(world, side(2), "Every human was turned into a zombie!");
      else if (timeUp) finish(world, side(2), "Time's up — the parent zombie survived!");
      break;
    case "spy": {
      const spy = P.find((p) => p.role === "spy")!;
      if (!spy.alive) finish(world, side(1), `The spy was ${spy.name}! Innocents win!`);
      else if (alive.length === 1 || timeUp) finish(world, [spy], `The spy (${spy.name}) wins!`);
      break;
    }
  }
}

export function step(world: World, inputs: Map<string, Input>, dt: number) {
  world.events = [];
  if (world.over) return;
  world.time += dt;
  for (const p of world.players) {
    p.protectedT = Math.max(0, p.protectedT - dt);
    if (!p.alive) continue;
    const inp = inputs.get(p.id); if (!inp) continue;
    p.yaw = inp.yaw;
    let mx = inp.moveX, mz = inp.moveZ; const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const f = fwd(p.yaw), rgt = { x: -f.z, z: f.x };
    const sp = (inp.sprint ? T.sprintSpeed : T.walkSpeed) * p.speedMul;
    p.x += (f.x * mz + rgt.x * mx) * sp * dt; p.z += (f.z * mz + rgt.z * mx) * sp * dt;
    collide(world.map, p);
    p.x = Math.max(-world.bounds.w / 2 + T.radius, Math.min(world.bounds.w / 2 - T.radius, p.x));
    p.z = Math.max(-world.bounds.d / 2 + T.radius, Math.min(world.bounds.d / 2 - T.radius, p.z));
  }
  // soft player-vs-player separation so nobody can stack on the same spot
  const live = world.players.filter((p) => p.alive);
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], b = live[j]; const dx = b.x - a.x, dz = b.z - a.z; const d = Math.hypot(dx, dz);
    if (d < T.radius * 2) {
      const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, push = (T.radius * 2 - d) / 2;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      collide(world.map, a); collide(world.map, b);
    }
  }
  for (const a of world.players) {
    if (!a.alive) continue;
    const inp = inputs.get(a.id);
    let target: Player | null = null;
    if (inp?.rip) {
      let best = 1e9;
      for (const v of world.players) if (canRip(world, a, v)) { const d = Math.hypot(v.x - a.x, v.z - a.z); if (d < best) { best = d; target = v; } }
    }
    if (!target) { a.ripTarget = null; a.ripProgress = 0; continue; }
    if (a.ripTarget === target.id) a.ripProgress += dt; else { a.ripTarget = target.id; a.ripProgress = dt; }
    if (a.ripProgress >= T.ripTime) { a.ripProgress = 0; a.ripTarget = null; resolveRip(world, a, target); }
  }
  if (world.revive) {
    for (const p of world.players) {
      if (!p.alive) continue;
      if (!p.carry) { // pick up a teammate's torn tag by walking over it
        const i = world.dropped.findIndex((d) => {
          const o = world.players.find((q) => q.id === d.owner)!;
          return o.team === p.team && !o.alive && Math.hypot(d.x - p.x, d.z - p.z) < 1.0;
        });
        if (i >= 0) { p.carry = world.dropped[i].owner; world.events.push({ type: "pickup", attacker: p.id, victim: p.carry }); world.dropped.splice(i, 1); }
      } else if (Math.hypot(p.x - world.jail[0], p.z - world.jail[1]) < 2.6) { // bring it into the jail to revive
        const v = world.players.find((q) => q.id === p.carry)!;
        if (!v.alive) {
          v.alive = true; v.tagOn = true; v.protectedT = T.reviveProtect; v.x = world.jail[0]; v.z = world.jail[1] + 4.8;
          world.events.push({ type: "revive", attacker: p.id, victim: v.id });
        }
        p.carry = null;
      }
    }
  }
  checkWin(world);
}

/** Bot brain: hunts what its role/mode lets it rip, flees what can rip it. */
export function botInput(world: World, b: Player, dt: number): Input {
  b.thinkT -= dt;
  const roleMode = world.mode === "oneSided" || world.mode === "oneVsAll" || world.mode === "zombie";
  const agg = Math.min(1, world.time / 90); // bots get bolder as the match drags on
  const fleeRange = (roleMode ? 9 : T.botFleeRange) * (b.role === "human" ? 0.6 : roleMode ? 1 : 1 - 0.8 * agg);
  const straight = roleMode && b.role !== "human";
  let moveX = 0, moveZ = 1, rip = false, sprint = false, yaw = b.yaw;
  const others = world.players.filter((p) => p.alive && p.id !== b.id);
  if (b.role === "innocent" && (!b.suspect || !others.some((o) => o.id === b.suspect) || Math.random() < dt / 20)) b.suspect = others.length ? pick(others).id : null;
  let threat: Player | null = null, prey: Player | null = null, pd = 1e9, td = 1e9;
  for (const o of others) {
    const d = Math.hypot(o.x - b.x, o.z - b.z);
    if (d > T.botSightRange || !hasLOS(world.map, b.x, b.z, o.x, o.z)) continue;
    const toOYaw = Math.atan2(-(o.x - b.x), -(o.z - b.z));
    const oNotInFront = angDiff(toOYaw, b.yaw) > Math.PI / 2;
    if (!(b.role === "human" && o.role === "parent" && b.skill > 1.0) && d < (b.role === "parent" ? 2.5 : fleeRange) && (roleMode ? b.role !== "parent" || oNotInFront : oNotInFront) && mayRip(world, o, b) === "ok" && b.protectedT <= 0 && d < td) { td = d; threat = o; }
    const legit = mayRip(world, b, o) === "ok" && o.protectedT <= 0 && o.tagOn && (b.role !== "innocent" || o.id === b.suspect);
    if (legit && d < pd) { pd = d; prey = o; }
  }
  // face-to-face standoff: the less skilled bot yields and runs, so the other can get behind it
  if (!threat && prey && !straight && pd < 2.5 && b.skill < prey.skill && !canRip(world, b, prey)) {
    const toMe = Math.atan2(-(b.x - prey.x), -(b.z - prey.z));
    if (angDiff(prey.yaw, toMe) < Math.PI / 2) threat = prey;
  }
  const turn = (target: number, rate: number) => {
    let d = target - yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    yaw += Math.max(-rate * dt, Math.min(rate * dt, d));
  };
  const faceGoal = (rate: number) => turn(Math.atan2(-(b.goalX - b.x), -(b.goalZ - b.z)), rate);
  if (threat) {
    let ax = b.x - threat.x, az = b.z - threat.z; const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    const cl = Math.hypot(b.x, b.z) || 1; // bias toward the middle so fleeing bots don't pin themselves in corners
    ax += (-b.x / cl) * 0.7; az += (-b.z / cl) * 0.7;
    turn(Math.atan2(-ax, -az), 6); sprint = true;
  } else if (b.carry && !(prey && pd < 3)) { // run a teammate's tag to the jail
    b.goalX = world.jail[0]; b.goalZ = world.jail[1]; faceGoal(5); sprint = true;
  } else if (prey) {
    if (straight) { turn(Math.atan2(-(prey.x - b.x), -(prey.z - b.z)), 6); sprint = true; }
    else { // stalk: aim just behind the prey, then close in
      const bf = fwd(prey.yaw + Math.PI); const far = pd > 3;
      const tx = far ? prey.x + bf.x * 1.0 : prey.x, tz = far ? prey.z + bf.z * 1.0 : prey.z;
      turn(Math.atan2(-(tx - b.x), -(tz - b.z)), 4.5 * b.skill); sprint = far;
      if (!far && !canRip(world, b, prey)) { // face to face: circle toward their back
        const f = fwd(yaw), rgt = { x: -f.z, z: f.x };
        const back = fwd(prey.yaw + Math.PI), px = prey.x + back.x - b.x, pz = prey.z + back.z - b.z;
        moveX = px * rgt.x + pz * rgt.z >= 0 ? 1 : -1; moveZ = pd < 0.9 ? -0.4 : 0.3; sprint = true;
      }
    }
    if (pd < T.ripRange) rip = true;
  } else {
    const chasing = straight && mayRipAny(world, b);
    const drop = world.revive ? world.dropped.find((d) => world.players.find((q) => q.id === d.owner)!.team === b.team) : undefined;
    if (drop) { b.goalX = drop.x; b.goalZ = drop.z; }
    else if (chasing && b.thinkT <= 0) { // chasers sniff out the nearest legal prey
      const t = others.filter((o) => mayRip(world, b, o) === "ok").sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
      if (t) { b.goalX = t.x; b.goalZ = t.z; b.thinkT = 1.5; }
    } else if (b.thinkT <= 0 || Math.hypot(b.goalX - b.x, b.goalZ - b.z) < 1.5) {
      b.goalX = (Math.random() - 0.5) * (world.bounds.w - 4); b.goalZ = (Math.random() - 0.5) * (world.bounds.d - 4); b.thinkT = 4 + Math.random() * 4;
    }
    faceGoal(3.5); sprint = chasing;
  }
  return { moveX, moveZ, yaw, sprint, rip };
}

const mayRipAny = (world: World, a: Player) => world.players.some((o) => o.alive && o.id !== a.id && mayRip(world, a, o) === "ok");
