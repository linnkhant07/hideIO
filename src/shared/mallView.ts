// Read-only selectors for the client (Dev 3 never reads sim internals): HUD, missions, cues, items, cabs, per-player view.
import { MALL } from "./config";
import { cabDoors, playerY, ripFloor } from "./mall";
import type { FloorId } from "./level/types";
import type { ItemKind, MissionKind, MissionStatus } from "./missions/types";
import { MISSION_IMPLS } from "./missions/index";
import { itemOf } from "./missions/util";
import type { Player, World } from "./types";

export interface MissionHudRow { id: string; kind: MissionKind; title: string; blurb: string; icon: string; status: MissionStatus; progress: number; floor: FloorId | null; x: number | null; z: number | null; pinned: boolean }
export interface CueRow { floor: FloorId; x: number; z: number; strength: number; kind: "step" | "rip" | "ding" | "siren" | "pulse" }

export function getMissionHud(world: World, meId: string): MissionHudRow[] {
  const mall = world.mall, me = world.players.find((p) => p.id === meId);
  if (!mall || !me || me.role !== "hider") return [];
  let pins = 0;
  return mall.defs.flatMap((d, i) => {
    const m = mall.missions[i]; if (m.status === "locked") return [];
    const t = MISSION_IMPLS[d.kind]!.target(world, d, m);
    const pinned = m.status !== "done" && pins++ < 3;
    return [{ id: d.id, kind: d.kind, title: d.title, blurb: d.blurb, icon: d.icon, status: m.status, progress: m.progress, floor: (t?.floor ?? null) as FloorId | null, x: t?.x ?? null, z: t?.z ?? null, pinned }];
  });
}

/** Cues the player can hear: footsteps (6/12 m), rips (14 m), elevator dings (20 m); x0.5 one floor away, 0 beyond. */
export function getCues(world: World, meId: string): CueRow[] {
  const me = world.players.find((p) => p.id === meId), mall = world.mall; if (!me || !mall) return [];
  const out: CueRow[] = [];
  const hear = (floor: number, x: number, z: number, loud: number, kind: CueRow["kind"]) => {
    const df = Math.abs(floor - me.floor), f = df === 0 ? 1 : df === 1 ? 0.5 : 0; if (!f) return;
    const d = Math.hypot(x - me.x, z - me.z), r = loud * f; if (d <= r) out.push({ floor: floor as FloorId, x, z, strength: 1 - d / r, kind });
  };
  for (const p of world.players) {
    if (p.id === me.id || !p.alive) continue;
    const sp = Math.hypot(p.vx, p.vz); if (p.conn || sp < 0.5) continue;
    hear(p.floor, p.x, p.z, sp > 5.2 ? MALL.sprintLoud : MALL.walkLoud, "step");
  }
  for (const e of world.events) if ((e.type === "ripStart" || e.type === "struggle" || e.type === "rip") && e.x !== undefined) hear(e.floor ?? 1, e.x, e.z!, MALL.ripLoud, "rip");
  for (const f of mall.fx) if (f.type === "elevatorDing") { const c = mall.level.connectors.find((q) => q.id === f.id)!; if (c.kind === "elevator") hear(f.floor, c.shaft.x, c.shaft.z, MALL.dingLoud, "ding"); }
  return out;
}

export const visibleItems = (world: World) => (world.mall?.items ?? []).filter((i) => i.carrier || i.loose).map((i) => ({ id: i.id, kind: i.kind as ItemKind, floor: i.floor, x: i.x, z: i.z, loose: i.loose, colour: i.colour }));
export const cabViews = (world: World) => (world.mall?.cabs ?? []).map((c) => ({ id: c.id, floorF: c.floorF, doors: cabDoors(world, c.id) }));

/** Per-player fields for PlayerView (api.ts). */
export function playerView(world: World, p: Player) {
  const it = itemOf(world, p.item);
  return { floor: p.floor, y: playerY(world, p), carry: (it?.kind ?? null) as ItemKind | null, carryColour: it?.colour ?? 0, onConnector: p.conn?.id ?? null, inCab: p.cab, interacting: p.interacting };
}

/** HudView fields for the mall (merge into HudView). */
export function getMallHud(world: World, meId: string) {
  const mall = world.mall!, me = world.players.find((p) => p.id === meId)!;
  const it = itemOf(world, me.item);
  const cab = me.cab ? mall.cabs.find((c) => c.id === me.cab)! : null;
  const runners = world.players.filter((p) => p.role === "hider");
  return {
    floor: me.floor, digits: mall.code.map((d, i) => (i < mall.digits ? d : null)), jailed: runners.filter((p) => !p.alive).length,
    catchersReleasedIn: Math.max(0, mall.releaseAt - world.time), missions: getMissionHud(world, meId), cues: getCues(world, meId),
    boost: me.boostToken, interactProgress: me.interactProg, carryLine: it ? (it.kind === "ball" ? `Carrying ball ${it.colour + 1}` : `Carrying ${it.kind}`) : "",
    cab: cab ? { id: cab.id, floor: Math.round(cab.floorF), doors: cabDoors(world, cab.id), occupants: world.players.filter((p) => p.cab === cab.id).length } : null,
    pa: mall.fx.find((f) => f.type === "pa")?.text ?? null, role: (me.role === "chaser" ? "catcher" : "runner") as "runner" | "catcher",
    exitProgress: mall.exit.progress / mall.exit.need, timeLeft: Math.max(0, mall.roundTime - world.time), outcome: mall.outcome,
  };
}
export { ripFloor };
