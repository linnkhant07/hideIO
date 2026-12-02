// Bot brain. All randomness comes from the seeded world RNG, so bots are deterministic too.
import { T } from "./config";
import { angDiff, fwd, hasLOS } from "./map";
import { pickOne, rand } from "./rng";
import { mallBotInput } from "./mallBots";
import { canRip, mayRip, ripperOf } from "./sim";
import type { Input, Player, World } from "./types";

const JAIL_HALF = 3.2; // jail walls are +-3 around the centre
const mayRipAny = (world: World, a: Player) => world.players.some((o) => o.alive && o.id !== a.id && mayRip(world, a, o) === "ok");


const inJail = (world: World, x: number, z: number, margin: number) => Math.abs(x - world.jail[0]) < JAIL_HALF + margin && Math.abs(z - world.jail[1]) < JAIL_HALF + margin;
const inBox = (world: World, x: number, z: number, margin: number) => world.map.some((bx) => Math.abs(x - bx.x) < bx.w / 2 + margin && Math.abs(z - bx.z) < bx.d / 2 + margin);

/** Random wander goal: open floor only, never inside the jail or a shelf/pillar. */
function pickGoal(world: World, b: Player) {
  for (let i = 0; i < 12; i++) {
    const x = (rand(world) - 0.5) * (world.bounds.w - 4), z = (rand(world) - 0.5) * (world.bounds.d - 4);
    if (!inJail(world, x, z, 0.8) && !inBox(world, x, z, 0.7)) { b.goalX = x; b.goalZ = z; return; }
  }
  b.goalX = 0; b.goalZ = 0;
}

/** Where to steer for a target: targets inside the jail are reached through the south door gap, never through the wall. */
export function routeTo(world: World, b: Player, gx: number, gz: number): [number, number] {
  const [jx, jz] = world.jail;
  if (!inJail(world, gx, gz, 0)) return [gx, gz];
  const throughDoor = Math.abs(b.x - jx) < 0.9 && b.z < jz + 4.8;
  const inside = Math.abs(b.x - jx) < JAIL_HALF && Math.abs(b.z - jz) < JAIL_HALF;
  return throughDoor || inside ? [gx, gz] : [jx, jz + 4.4];
}

/**
 * Hunts what its role/mode lets it rip, flees what can rip it.
 * Personalities: coward (flees early, hunts only at close range, still fights back in the last 3),
 * hunter (barely flees, chases anything in sight), traitor (stalks quietly, sprints only for the last metres).
 * Humanisation: reaction delay (noticing takes reactionT seconds) and rare mistakes (<= 1 per T.mistakeSpacing s).
 */
export function botInput(world: World, b: Player, dt: number): Input {
  if (world.mall) return mallBotInput(world, b, dt);
  b.thinkT -= dt; b.mistakeCd = Math.max(0, b.mistakeCd - dt); b.mistakeT = Math.max(0, b.mistakeT - dt);
  if (b.mistakeT <= 0) b.mistakeKind = null;
  const roleMode = world.mode === "oneSided" || world.mode === "oneVsAll" || world.mode === "zombie";
  const agg = Math.min(1, world.time / 90); // bots get bolder as the match drags on
  const aliveN = world.players.reduce((n, p) => n + (p.alive ? 1 : 0), 0);
  const cowardly = b.personality === "coward" && aliveN > 3;
  const fleeMul = cowardly ? 1.7 : b.personality === "coward" ? 1 : b.personality === "hunter" ? 0.45 : 0.8;
  const fleeRange = (roleMode ? 9 : T.botFleeRange) * (b.role === "human" ? 0.6 : roleMode ? 1 : 1 - 0.8 * agg) * fleeMul;
  const straight = roleMode && b.role !== "human";
  const huntRange = cowardly && !straight ? 4.5 : T.botSightRange;
  let moveX = 0, moveZ = 1, rip = false, sprint = false, yaw = b.yaw;
  const others = world.players.filter((p) => p.alive && p.id !== b.id);
  if (b.role === "innocent" && (!b.suspect || !others.some((o) => o.id === b.suspect) || rand(world) < dt / 20)) b.suspect = others.length ? pickOne(world, others).id : null;
  let threat: Player | null = null, prey: Player | null = null, pd = 1e9, td = 1e9;
  for (const o of others) {
    const d = Math.hypot(o.x - b.x, o.z - b.z);
    if (d > T.botSightRange || !hasLOS(world.map, b.x, b.z, o.x, o.z)) continue;
    const toOYaw = Math.atan2(-(o.x - b.x), -(o.z - b.z));
    const oNotInFront = angDiff(toOYaw, b.yaw) > Math.PI / 2;
    if (!(b.role === "human" && o.role === "parent" && b.skill > 1.0) && d < (b.role === "parent" ? 2.5 : fleeRange) && (roleMode ? b.role !== "parent" || oNotInFront : oNotInFront) && mayRip(world, o, b) === "ok" && b.protectedT <= 0 && d < td) { td = d; threat = o; }
    const legit = mayRip(world, b, o) === "ok" && o.protectedT <= 0 && o.tagOn && d <= huntRange && (b.role !== "innocent" || o.id === b.suspect);
    if (legit && d < pd) { pd = d; prey = o; }
  }
  // face-to-face standoff: the less skilled bot yields and runs, so the other can get behind it
  if (!threat && prey && !straight && pd < 2.5 && b.skill < prey.skill && !canRip(world, b, prey)) {
    const toMe = Math.atan2(-(b.x - prey.x), -(b.z - prey.z));
    if (angDiff(prey.yaw, toMe) < Math.PI / 2) threat = prey;
  }
  // reaction delay: a bot only acts on something it has seen for reactionT seconds
  b.threatSeenT = threat ? b.threatSeenT + dt : 0; b.preySeenT = prey ? b.preySeenT + dt : 0;
  if (b.threatSeenT < b.reactionT) threat = null;
  if (b.preySeenT < b.reactionT) prey = null;
  // mistakes: lose track of prey, mis-time a rip, or flee the wrong way (never more than one per spacing window)
  if (b.mistakeCd <= 0 && b.mistakeT <= 0 && (prey || threat) && rand(world) < dt * T.mistakeRate) {
    b.mistakeKind = threat ? "wrong" : pd < 3 && rand(world) < 0.5 ? "badrip" : "lose";
    b.mistakeT = b.mistakeKind === "badrip" ? 0.2 : 1; b.mistakeCd = T.mistakeSpacing; b.stats.mistakes++;
  }
  if (b.mistakeKind === "lose") prey = null;
  const turn = (target: number, rate: number) => {
    let d = target - yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    yaw += Math.max(-rate * dt, Math.min(rate * dt, d));
  };
  const faceGoal = (rate: number) => { const [gx, gz] = routeTo(world, b, b.goalX, b.goalZ); turn(Math.atan2(-(gx - b.x), -(gz - b.z)), rate); };
  if (threat) {
    b.stats.fleeT += dt;
    let ax = b.x - threat.x, az = b.z - threat.z; const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    const cl = Math.hypot(b.x, b.z) || 1; // bias toward the middle so fleeing bots don't pin themselves in corners
    ax += (-b.x / cl) * 0.7; az += (-b.z / cl) * 0.7;
    if (b.mistakeKind === "wrong") { const c = Math.cos(2.4), s = Math.sin(2.4); [ax, az] = [ax * c - az * s, ax * s + az * c]; }
    turn(Math.atan2(-ax, -az), 6); sprint = true;
  } else if (b.carry && !(prey && pd < 3)) { // run a teammate's tag to the jail
    b.goalX = world.jail[0]; b.goalZ = world.jail[1]; faceGoal(5); sprint = true;
  } else if (prey) {
    b.stats.huntT += dt;
    if (straight) { turn(Math.atan2(-(prey.x - b.x), -(prey.z - b.z)), 6); sprint = true; }
    else { // stalk: aim just behind the prey, then close in
      const bf = fwd(prey.yaw + Math.PI); const far = pd > 3;
      const tx = far ? prey.x + bf.x * 1.0 : prey.x, tz = far ? prey.z + bf.z * 1.0 : prey.z;
      turn(Math.atan2(-(tx - b.x), -(tz - b.z)), 4.5 * b.skill * (b.personality === "hunter" ? 1.2 : 1));
      sprint = far && (b.personality !== "traitor" || pd < 5.5);
      if (!far && !canRip(world, b, prey)) { // face to face: circle toward their back
        const f = fwd(yaw), rgt = { x: -f.z, z: f.x };
        const back = fwd(prey.yaw + Math.PI), px = prey.x + back.x - b.x, pz = prey.z + back.z - b.z;
        moveX = px * rgt.x + pz * rgt.z >= 0 ? 1 : -1; moveZ = pd < 0.9 ? -0.4 : 0.3; sprint = true;
      }
    }
    rip = canRip(world, b, prey) || (b.mistakeKind === "badrip" && pd < 3);
  } else {
    const chasing = straight && mayRipAny(world, b);
    // revive mode: only the nearest free teammate fetches a dropped tag, everyone else keeps wandering
    let drop: { x: number; z: number } | undefined;
    if (world.revive) {
      let bd = 1e9;
      for (const d of world.dropped) {
        if (world.players.find((q) => q.id === d.owner)!.team !== b.team) continue;
        const mine = Math.hypot(d.x - b.x, d.z - b.z);
        const nearest = !world.players.some((o) => o !== b && o.alive && !o.carry && o.team === b.team && Math.hypot(d.x - o.x, d.z - o.z) < mine);
        if (nearest && mine < bd) { bd = mine; drop = d; }
      }
    }
    if (drop) { b.goalX = drop.x; b.goalZ = drop.z; }
    else if (chasing && b.thinkT <= 0) { // chasers sniff out the nearest legal prey
      const t = others.filter((o) => mayRip(world, b, o) === "ok").sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
      if (t) { b.goalX = t.x; b.goalZ = t.z; b.thinkT = 1.5; }
    } else if (b.thinkT <= 0 || Math.hypot(b.goalX - b.x, b.goalZ - b.z) < 1.5 || inJail(world, b.goalX, b.goalZ, 0.4) && !b.carry) {
      pickGoal(world, b); b.thinkT = 4 + rand(world) * 4;
    }
    faceGoal(3.5); sprint = chasing;
  }

  // defence: when someone is ripping me, dodge (if willing and ready) or mash struggle, after the reaction delay
  let dodge = false, struggle = false;
  if (ripperOf(world, b)) {
    if (b.ripBeingT <= 0) b.defendRoll = rand(world);
    b.ripBeingT += dt;
    if (b.ripBeingT >= b.reactionT) {
      const willing = b.personality === "coward" ? 0.9 : b.personality === "hunter" ? 0.5 : 0.7;
      if (b.defendRoll < willing && b.dodgeCd <= 0) dodge = true;
      else struggle = Math.floor(world.time * 12) % 2 === 0;
    }
  } else b.ripBeingT = 0;
  // stuck detector: barely moved for 1.5 s while trying to walk => new goal + a short sidestep
  b.sideT = Math.max(0, b.sideT - dt);
  if (Math.hypot(b.x - b.stuckX, b.z - b.stuckZ) > 0.4) { b.stuckX = b.x; b.stuckZ = b.z; b.stuckT = 0; }
  else if (rip || b.ripTarget || ripperOf(world, b) || b.dodgeT > 0 || b.recoverT > 0 || b.exhaustT > 0 || (prey && pd < 2.5)) b.stuckT = 0;
  else if ((b.stuckT += dt) > 1.5) {
    b.stuckT = 0; pickGoal(world, b); b.thinkT = 4; b.sideT = 0.5; b.sideDir = rand(world) < 0.5 ? 1 : -1; yaw += b.sideDir * 1.2;
  }
  if (b.sideT > 0) { moveX = b.sideDir; moveZ = 0.6; }
  return { moveX, moveZ, yaw, sprint, rip, dodge, struggle };
}
