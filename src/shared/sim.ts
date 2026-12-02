// Pure game simulation. No DOM, no three.js, no wall-clock, no unseeded randomness: deterministic given a seed.
import { MODES, T } from "./config";
import { angDiff, collide, fwd, hasLOS, makeMap, wrapAngle } from "./map";
import { pickOne, rand, randRange, shuffle } from "./rng";
import type { GameEvent, Input, Mode, Personality, Player, World } from "./types";

const PERSONALITIES: Personality[] = ["coward", "hunter", "traitor"];

export function createWorld(mode: Mode, names: { id: string; name: string; isBot: boolean }[], seed = 1): World {
  const m = makeMap();
  const world: World = {
    mode, timeLimit: MODES[mode].timeLimit, revive: mode === "teams", rng: seed | 0, map: m.map, bounds: m.bounds, jail: m.jail,
    players: [], time: 0, dropped: [], over: false, winText: "", winners: [], events: [],
  };
  const players: Player[] = names.map((n, i) => {
    const [x, z] = m.spawns[i % m.spawns.length];
    return {
      id: n.id, name: n.name, isBot: n.isBot, x, z, yaw: rand(world) * Math.PI * 2, vx: 0, vz: 0,
      alive: true, ripProgress: 0, ripTarget: null,
      team: 0, role: "none", lives: 1, tagType: "normal", tagOn: true, carry: null, protectedT: 0, speedMul: 1, suspect: null,
      stamina: 1, staminaDelay: 0, exhaustT: 0, dodgeT: 0, dodgeCd: 0, dodgeDx: 0, dodgeDz: -1, recoverT: 0,
      tearProgress: 0, tearStage: 0, struggleBonus: 0, struggleLock: 0, ripBuf: 0, dodgeBuf: 0, ripArmed: false,
      prevRip: false, prevDodge: false, prevStruggle: false, warnLevel: 0, warnT: 0,
      stats: { rips: 0, dodges: 0, struggles: 0, whiffs: 0, fleeT: 0, huntT: 0, mistakes: 0 },
      goalX: x, goalZ: z, thinkT: 0, skill: 0.75 + rand(world) * 0.7,
      personality: pickOne(world, PERSONALITIES), reactionT: randRange(world, T.botReactMin, T.botReactMax),
      threatSeenT: 0, preySeenT: 0, mistakeCd: rand(world) * 10, mistakeT: 0, mistakeKind: null, ripBeingT: 0, defendRoll: 0,
      stuckX: x, stuckZ: z, stuckT: 0, sideT: 0, sideDir: 1,
    };
  });
  world.players = players;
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
      const parent = pickOne(world, bots);
      players.forEach((p) => { p.role = p === parent ? "parent" : "human"; p.team = p === parent ? 2 : 1; });
      break;
    }
    case "spy": {
      const spy = rand(world) < 0.5 ? players[0] : pickOne(world, bots);
      players.forEach((p) => { p.role = p === spy ? "spy" : "innocent"; p.team = p === spy ? 2 : 1; });
      break;
    }
    case "specials": {
      const idx = shuffle(world, players.map((_, i) => i));
      idx.slice(0, 2).forEach((i) => { players[i].tagType = "double"; players[i].lives = 2; });
      idx.slice(2, 4).forEach((i) => { players[i].tagType = "trap"; });
      break;
    }
    default: break;
  }
  return world;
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

/** Can `a` currently rip `v`'s tag? (tag is on v's back; dodging victims are untouchable) */
export function canRip(world: World, a: Player, v: Player): boolean {
  if (!a.alive || !v.alive || a.id === v.id || v.protectedT > 0 || v.dodgeT > 0 || !v.tagOn) return false;
  if (mayRip(world, a, v) === "no") return false;
  const dx = v.x - a.x, dz = v.z - a.z; const dist = Math.hypot(dx, dz);
  if (dist > T.ripRange) return false;
  const toVictimYaw = Math.atan2(-dx, -dz);
  if (angDiff(a.yaw, toVictimYaw) > T.ripFacing) return false;
  const toAttackerYaw = Math.atan2(dx, dz);
  if (angDiff(toAttackerYaw, v.yaw + Math.PI) > T.ripBackCone) return false;
  return hasLOS(world.map, a.x, a.z, v.x, v.z);
}

/** Nearest hostile that could rip `me` (in the rear arc, with LOS, inside warn range). bearing: rad from my facing, + = to my left. */
export function threatOf(world: World, me: Player): { dist: number; bearing: number; level: 1 | 2 } | null {
  if (!me.alive || !me.tagOn) return null;
  let best: { dist: number; bearing: number; level: 1 | 2 } | null = null;
  for (const o of world.players) {
    if (!o.alive || o.id === me.id || mayRip(world, o, me) !== "ok") continue;
    const dx = o.x - me.x, dz = o.z - me.z, dist = Math.hypot(dx, dz);
    if (dist > T.warnRange1 || (best && dist >= best.dist)) continue;
    const yawTo = Math.atan2(-dx, -dz);
    if (angDiff(yawTo, me.yaw + Math.PI) > T.warnArc || !hasLOS(world.map, me.x, me.z, o.x, o.z)) continue;
    best = { dist, bearing: wrapAngle(yawTo - me.yaw), level: dist < T.warnRange2 ? 2 : 1 };
  }
  return best;
}

export function eliminate(world: World, p: Player) {
  if (!p.alive) return;
  if (world.revive) world.dropped.push({ owner: p.id, x: p.x, z: p.z });
  if (p.carry) { world.dropped.push({ owner: p.carry, x: p.x, z: p.z }); p.carry = null; }
  p.alive = false; p.tagOn = false; p.ripProgress = 0; p.ripTarget = null; p.vx = p.vz = 0; p.dodgeT = 0;
  const idx = (world.players.filter((q) => !q.alive).length - 1) % 9;
  p.x = world.jail[0] - 1.5 + (idx % 3) * 1.5; p.z = world.jail[1] - 1.5 + Math.floor(idx / 3) * 1.5;
}

function resolveRip(world: World, a: Player, v: Player) {
  const x = v.x, z = v.z;
  const ev = (type: GameEvent["type"]) => world.events.push({ type, attacker: a.id, victim: v.id, x, z });
  if (mayRip(world, a, v) === "friendly") { eliminate(world, a); ev("friendly"); return; } // team-kill penalty (Ep 84)
  if (v.tagType === "trap") { v.tagType = "normal"; eliminate(world, a); ev("trap"); return; }
  if (v.lives > 1) { v.lives--; v.protectedT = 1; ev("damage"); return; }
  a.stats.rips++;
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

const endRip = (a: Player) => { a.ripProgress = 0; a.ripTarget = null; a.struggleBonus = 0; a.tearStage = 0; };
/** The attacker currently holding a grab on `v`, if any. */
export const ripperOf = (world: World, v: Player) => world.players.find((a) => a.alive && a.ripTarget === v.id);

export function step(world: World, inputs: Map<string, Input>, dt: number) {
  world.events = [];
  if (world.over) return;
  world.time += dt;
  const inputOf = (p: Player): Input => inputs.get(p.id) ?? { moveX: 0, moveZ: 0, yaw: p.yaw, sprint: false, rip: false, dodge: false, struggle: false };

  for (const p of world.players) {
    p.protectedT = Math.max(0, p.protectedT - dt);
    p.dodgeT = Math.max(0, p.dodgeT - dt); p.dodgeCd = Math.max(0, p.dodgeCd - dt); p.recoverT = Math.max(0, p.recoverT - dt);
    p.struggleLock = Math.max(0, p.struggleLock - dt); p.exhaustT = Math.max(0, p.exhaustT - dt);
    p.staminaDelay = Math.max(0, p.staminaDelay - dt);
    p.ripBuf = Math.max(0, p.ripBuf - dt); p.dodgeBuf = Math.max(0, p.dodgeBuf - dt);
    if (!p.alive) continue;
    const inp = inputOf(p);
    p.yaw = inp.yaw;

    // dodge (buffered): Space/Shift tap. While being ripped, a Space press is a struggle instead.
    const dodgeEdge = inp.dodge && !p.prevDodge; p.prevDodge = inp.dodge;
    if (dodgeEdge && !(inp.struggle && ripperOf(world, p))) p.dodgeBuf = T.inputBuffer;
    let mx = inp.moveX, mz = inp.moveZ; const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const f = fwd(p.yaw), rgt = { x: -f.z, z: f.x };
    let dirx = f.x * mz + rgt.x * mx, dirz = f.z * mz + rgt.z * mx;
    if (p.dodgeBuf > 0 && p.dodgeCd <= 0 && p.dodgeT <= 0 && p.recoverT <= 0) {
      const dl = Math.hypot(dirx, dirz);
      p.dodgeDx = dl > 0.01 ? dirx / dl : f.x; p.dodgeDz = dl > 0.01 ? dirz / dl : f.z;
      p.dodgeT = T.dodgeTime; p.dodgeCd = T.dodgeCd; p.dodgeBuf = 0; p.stats.dodges++;
      world.events.push({ type: "dodge", attacker: p.id, victim: p.id });
    }

    // velocity: accel 0.1s / decel 0.06s toward the wish velocity; dodge overrides
    if (p.dodgeT > 0) { p.vx = p.dodgeDx * T.dodgeSpeed; p.vz = p.dodgeDz * T.dodgeSpeed; }
    else {
      const moving = Math.hypot(mx, mz) > 0.01;
      const wantSprint = inp.sprint && moving && p.stamina > 0 && p.exhaustT <= 0 && p.recoverT <= 0;
      const sp = (wantSprint ? T.sprintSpeed : T.walkSpeed) * p.speedMul * (p.recoverT > 0 ? T.recoverSpeedMul : 1);
      const tx = dirx * sp, tz = dirz * sp;
      const rate = (Math.hypot(tx, tz) > Math.hypot(p.vx, p.vz) ? T.sprintSpeed / T.accelT : T.sprintSpeed / T.decelT) * dt;
      const ex = tx - p.vx, ez = tz - p.vz, el = Math.hypot(ex, ez);
      if (el <= rate) { p.vx = tx; p.vz = tz; } else { p.vx += (ex / el) * rate; p.vz += (ez / el) * rate; }
      if (wantSprint) {
        p.stamina -= dt / T.sprintTime; p.staminaDelay = T.staminaDelay;
        if (p.stamina <= 0) { p.stamina = 0; p.exhaustT = T.exhaustT; }
      } else if (p.staminaDelay <= 0) p.stamina = Math.min(1, p.stamina + dt / T.staminaRegenTime);
    }

    // integrate in sub-steps (no tunnelling at dodge speed); strip velocity pushed into walls so we slide, never snag
    const n = Math.max(1, Math.ceil((Math.hypot(p.vx, p.vz) * dt) / 0.2)), h = dt / n;
    for (let k = 0; k < n; k++) {
      const bx = p.x + p.vx * h, bz = p.z + p.vz * h;
      p.x = bx; p.z = bz; collide(world.map, p);
      p.x = Math.max(-world.bounds.w / 2 + T.radius, Math.min(world.bounds.w / 2 - T.radius, p.x));
      p.z = Math.max(-world.bounds.d / 2 + T.radius, Math.min(world.bounds.d / 2 - T.radius, p.z));
      const px = p.x - bx, pz = p.z - bz, pl = Math.hypot(px, pz);
      if (pl > 1e-6) { const nx = px / pl, nz = pz / pl, dot = p.vx * nx + p.vz * nz; if (dot < 0) { p.vx -= dot * nx; p.vz -= dot * nz; } }
    }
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

  // victim struggle mash: each press rolls the grab back, capped, with a lockout
  for (const v of live) {
    const inp = inputOf(v);
    const edge = inp.struggle && !v.prevStruggle; v.prevStruggle = inp.struggle;
    if (!edge || v.struggleLock > 0) continue;
    const att = ripperOf(world, v); if (!att) continue;
    const back = Math.min(T.struggleBack, T.struggleCap - att.struggleBonus);
    if (back <= 1e-9) continue;
    att.ripProgress = Math.max(0, att.ripProgress - back); att.struggleBonus += back;
    v.struggleLock = T.struggleLock; v.stats.struggles++;
    world.events.push({ type: "struggle", attacker: att.id, victim: v.id });
  }

  const whiff = (a: Player) => {
    a.recoverT = T.recoverT; a.ripArmed = false; a.ripBuf = 0; a.stats.whiffs++;
    world.events.push({ type: "ripWhiff", attacker: a.id, victim: a.id });
  };
  for (const a of world.players) {
    if (!a.alive) continue;
    const inp = inputOf(a);
    const edge = inp.rip && !a.prevRip; a.prevRip = inp.rip;
    if (edge && a.recoverT <= 0 && a.dodgeT <= 0) { a.ripBuf = T.inputBuffer; a.ripArmed = true; }
    if (a.recoverT > 0 || a.dodgeT > 0) { endRip(a); continue; }
    let target: Player | null = null;
    if (inp.rip || a.ripBuf > 0) {
      let best = 1e9;
      for (const v of world.players) if (canRip(world, a, v)) { const d = Math.hypot(v.x - a.x, v.z - a.z); if (d < best) { best = d; target = v; } }
    }
    if (target) {
      a.ripArmed = false;
      if (a.ripTarget !== target.id) {
        endRip(a); a.ripTarget = target.id;
        world.events.push({ type: "ripStart", attacker: a.id, victim: target.id });
      }
      a.ripProgress += dt;
      const tear = a.ripProgress / T.ripTime;
      if (a.tearStage < 1 && tear >= T.tearStage1 && tear < 1) { a.tearStage = 1; world.events.push({ type: "ripStaged", attacker: a.id, victim: target.id, stage: 1 }); }
      if (a.tearStage < 2 && tear >= T.tearStage2 && tear < 1) { a.tearStage = 2; world.events.push({ type: "ripStaged", attacker: a.id, victim: target.id, stage: 2 }); }
      if (a.ripProgress >= T.ripTime) { endRip(a); resolveRip(world, a, target); }
    } else {
      const prev = a.ripTarget ? world.players.find((q) => q.id === a.ripTarget) : undefined;
      const lost = !!prev && a.ripProgress > 0 && inp.rip && prev.alive && prev.tagOn;
      endRip(a);
      if (lost || (a.ripArmed && a.ripBuf <= 0)) whiff(a);
    }
  }
  for (const p of world.players) p.tearProgress = 0;
  for (const a of world.players) {
    const v = a.alive && a.ripTarget ? world.players.find((q) => q.id === a.ripTarget) : undefined;
    if (v) v.tearProgress = Math.max(v.tearProgress, Math.min(1, a.ripProgress / T.ripTime));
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

  // back-warning for human players (bots get no warning)
  for (const p of world.players) {
    p.warnT = Math.max(0, p.warnT - dt);
    if (p.isBot) continue;
    const th = threatOf(world, p), level = th ? th.level : 0;
    if (level !== p.warnLevel || (level > 0 && p.warnT <= 0)) {
      p.warnLevel = level; p.warnT = T.warnInterval;
      world.events.push({ type: "warn", attacker: "", victim: p.id, level, dist: th ? th.dist : 0, bearing: th ? th.bearing : 0 });
    }
  }
  checkWin(world);
}
