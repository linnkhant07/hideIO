// Minimal mall bots (throwaway): waypoint nav over a next-hop table, simple missions, flee/chase, stall watchdog.
// A bot is just a function World -> Input, the same shape a networked human produces.
import { MALL } from "./config";
import { hasLOS, fwd } from "./map";
import { rtOf, ripFloor } from "./mall";
import { nearestNode, nextHop } from "./nav";
import { rand } from "./rng";
import type { Input, Player, World } from "./types";
import type { StairDef, EscalatorDef } from "./level/types";
import { itemOf, spotOf } from "./missions/util";

interface Task { floor: number; x: number; z: number; r: number; act: "hold" | "tap" | "search" | "chase" | "none" }
const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);

export function mallBotInput(world: World, b: Player, dt: number): Input {
  const mall = world.mall!, rt = rtOf(world), nav = rt.nav, br = b.brain, lv = mall.level;
  const out: Input = { moveX: 0, moveZ: 0, yaw: b.yaw, sprint: false, rip: false, dodge: false, struggle: false, interact: false, pick: 0, boost: false };
  if (!b.alive) return out;
  br.t -= dt;
  const losF = (f: number) => (ax: number, az: number, bx: number, bz: number) => hasLOS(rt.inflated[f] ?? [], ax, az, bx, bz);
  const runner = b.role === "hider";
  let waiting = false;

  if (world.players.some((a) => a.alive && a.ripTarget === b.id)) out.struggle = Math.floor(world.time * 8) % 2 === 0;
  if (runner && b.boostToken && b.stamina < 0.3) out.boost = true;

  // ---- choose a task ----
  let task: Task | null = null;
  let flee: Player | null = null;
  if (runner) {
    let fd = 9;
    for (const c of world.players) {
      if (!c.alive || c.role !== "chaser" || ripFloor(world, c) !== ripFloor(world, b)) continue;
      const d = Math.hypot(c.x - b.x, c.z - b.z);
      if (d < fd && (b.conn || b.cab || hasLOS(rt.los[b.floor], b.x, b.z, c.x, c.z))) { fd = d; flee = c; }
    }
    task = runnerTask(world, b);
  } else {
    if (world.time < mall.releaseAt) { waiting = true; return out; }
    let best = 1e9, prey: Player | null = null;
    for (const p of world.players) {
      if (!p.alive || p.role !== "hider" || p.cab) continue;
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      let s = 1e9;
      if (p.floor === b.floor && d < MALL.senseR) s = d;
      else if (Math.abs(p.floor - b.floor) <= 2 && d <= 30 && lv.voids.some((v) => v.floors.includes(p.floor) && v.floors.includes(b.floor) && inZone(v.sightZone, p) && inZone(v.sightZone, b))) s = d + 10;
      if (s < best) { best = s; prey = p; }
    }
    if (prey) task = { floor: prey.floor, x: prey.x, z: prey.z, r: 1, act: "chase" };
  }
  if (!task) { // wander
    const g = br.goalNode >= 0 ? nav.nodes[br.goalNode] : null;
    if (!g || br.t <= 0 || (g.floor === b.floor && Math.hypot(g.x - b.x, g.z - b.z) < 1.5)) { br.goalNode = Math.floor(rand(world) * nav.n); br.t = 20; }
    const n = nav.nodes[br.goalNode]; task = { floor: n.floor, x: n.x, z: n.z, r: 1.2, act: "none" };
  }

  // ---- movement ----
  const go = (tx: number, tz: number, sprint: boolean) => { out.yaw = yawTo(tx - b.x, tz - b.z); out.moveZ = 1; out.sprint = sprint && b.stamina > 0.15; };
  if (b.conn) { // ride: continue toward the connector end that leads to the task floor
    const c = lv.connectors.find((q) => q.id === b.conn!.id) as StairDef | EscalatorDef;
    const e = c.kind === "stairs" ? { a: c.a, b: c.b } : { a: c.from, b: c.to };
    const px = e.b.x - e.a.x, pz = e.b.z - e.a.z, pl = Math.hypot(px, pz) || 1;
    const da = Math.abs(task.floor - e.a.floor), db = Math.abs(task.floor - e.b.floor), back = da < db || (da === db && b.conn.dir < 0);
    const sg = back ? -1 : 1;
    out.yaw = yawTo((px / pl) * sg, (pz / pl) * sg); out.moveZ = 1;
  } else if (flee) {
    const cur = nearestNode(nav, b.floor, b.x, b.z, losF(b.floor));
    let bs = -1e9, bn = -1;
    for (const e of nav.adj[cur] ?? []) {
      const q = nav.nodes[e.to]; if (q.floor !== b.floor || !losF(b.floor)(b.x, b.z, q.x, q.z)) continue;
      const sc = Math.hypot(q.x - flee.x, q.z - flee.z) - 0.35 * Math.hypot(q.x - b.x, q.z - b.z);
      if (sc > bs) { bs = sc; bn = e.to; }
    }
    if (bn >= 0) go(nav.nodes[bn].x, nav.nodes[bn].z, true); else go(b.x + (b.x - flee.x), b.z + (b.z - flee.z), true);
  } else {
    const dist = Math.hypot(task.x - b.x, task.z - b.z), here = b.floor === task.floor && !b.cab;
    if (here && task.act === "chase" && dist < 1.5) { out.yaw = yawTo(task.x - b.x, task.z - b.z); out.rip = true; out.moveZ = 0.6; out.sprint = true; }
    else if (here && task.act !== "none" && task.act !== "chase" && dist <= task.r) {
      waiting = true; out.yaw = b.yaw;
      if (task.act === "tap") out.interact = Math.floor(world.time * 10) % 2 === 0; else { out.interact = true; if (task.act === "search" && (br.searched += dt) > 1.7) { br.spot = ""; br.searched = 0; } }
    } else {
      const pt = route(world, b, task);
      if (pt) go(pt.x, pt.z, task.act === "chase" && b.stamina > 0.4 && dist < 14);
    }
  }
  if (b.cab) { out.pick = 0; } // bots do not use elevators

  // ---- stall watchdog ----
  if (Math.hypot(b.x - br.stallX, b.z - br.stallZ) > 1 || b.interacting || waiting) { br.stallX = b.x; br.stallZ = b.z; br.stallT = 0; }
  else if ((br.stallT += dt) > 8) {
    const n = nav.nodes[nearestNode(nav, b.floor, b.x, b.z)];
    b.x = n.x; b.z = n.z; b.floor = n.floor as Player["floor"]; b.conn = null; b.cab = null; br.stallT = 0; br.goalNode = -1; br.t = 0;
  }
  return out;
}

const inZone = (r: { x: number; z: number; w: number; d: number }, p: { x: number; z: number }) => Math.abs(p.x - r.x) <= r.w / 2 && Math.abs(p.z - r.z) <= r.d / 2;

function runnerTask(world: World, b: Player): Task | null {
  const mall = world.mall!, br = b.brain, idx = world.players.indexOf(b);
  if (mall.digits >= mall.code.length) { const s = mall.level.spots.find((q) => q.kind === "exitConsole")!; return { floor: s.floor, x: s.x, z: s.z, r: 1.2, act: "hold" }; }
  const stState = (kind: string) => { const i = mall.defs.findIndex((d) => d.kind === kind); return i >= 0 ? { def: mall.defs[i], m: mall.missions[i] } : null; };
  const ball = stState("runningBall"), st = stState("holdStation");
  const carried = itemOf(world, b.item);
  if (carried && ball) { const p = ball.def.params; const s = spotOf(world, (p as { rackSpot: string }).rackSpot); return { floor: s.floor, x: s.x, z: s.z, r: 1.5, act: "tap" }; }
  const loose = mall.items.find((i) => i.loose && i.floor === b.floor && Math.hypot(i.x - b.x, i.z - b.z) < 18);
  if (loose && !b.item) return { floor: loose.floor, x: loose.x, z: loose.z, r: 0.5, act: "none" };
  const pref = idx % 3 === 0 ? ["st", "ball"] : ["ball", "st"];
  for (const k of pref) {
    if (k === "st" && st && st.m.status !== "done" && st.m.status !== "locked") {
      const s = spotOf(world, (st.def.params as { spots: string[] }).spots[st.m.spotIdx]); return { floor: s.floor, x: s.x, z: s.z, r: 1.5, act: "hold" };
    }
    if (k === "ball" && ball && ball.m.status !== "done" && ball.m.status !== "locked") {
      const hides = (ball.def.params as { hideSpots: string[] }).hideSpots;
      if (!br.spot) { br.spot = hides[Math.floor(rand(world) * hides.length)]; br.searched = 0; }
      const s = spotOf(world, br.spot); return { floor: s.floor, x: s.x, z: s.z, r: 1.2, act: "search" };
    }
  }
  return null;
}

/** Steer point for this tick (same floor), following the next-hop table; at a landing, push into the connector. */
function route(world: World, b: Player, t: Task): { x: number; z: number } | null {
  const rt = rtOf(world), nav = rt.nav, lv = world.mall!.level;
  const losF = (f: number) => (ax: number, az: number, bx: number, bz: number) => hasLOS(rt.inflated[f] ?? [], ax, az, bx, bz);
  if (b.floor === t.floor && losF(b.floor)(b.x, b.z, t.x, t.z)) return { x: t.x, z: t.z };
  const goal = nearestNode(nav, t.floor, t.x, t.z, losF(t.floor)), cur = nearestNode(nav, b.floor, b.x, b.z, losF(b.floor));
  if (cur < 0 || goal < 0) return null;
  if (cur === goal) return { x: t.x, z: t.z };
  const nh = nextHop(nav, cur, goal); if (nh < 0) return null;
  const a = nav.nodes[cur], n2 = nav.nodes[nh];
  if (n2.floor === a.floor) return { x: n2.x, z: n2.z };
  const da = Math.hypot(b.x - a.x, b.z - a.z);
  if (da > 0.5 && !(b.brain.phase === 7 && da < 1.0)) { b.brain.phase = 0; return { x: a.x, z: a.z }; }
  b.brain.phase = 7;
  const same = (l: { floor: number; x: number; z: number }, n: { floor: number; x: number; z: number }) => l.floor === n.floor && l.x === n.x && l.z === n.z;
  for (const c of lv.connectors) {
    if (c.kind === "elevator") continue;
    const e = c.kind === "stairs" ? { a: c.a, b: c.b } : { a: c.from, b: c.to };
    const sg = same(e.a, a) && same(e.b, n2) ? 1 : same(e.b, a) && same(e.a, n2) ? -1 : 0;
    if (!sg) continue;
    const px = e.b.x - e.a.x, pz = e.b.z - e.a.z, pl = Math.hypot(px, pz), pd = pl > 0.5 ? { x: px / pl, z: pz / pl } : fwd(e.a.yaw);
    return { x: a.x + pd.x * sg * 2, z: a.z + pd.z * sg * 2 };
  }
  return null;
}
