import type { Spot } from "../level/types";
import type { MallState } from "../mallTypes";
import type { Player, World } from "../types";
import type { ItemState, MissionDef, MissionState } from "./types";

export const mallOf = (w: World): MallState => w.mall!;
export const spotOf = (w: World, id: string): Spot => w.mall!.level.spots.find((s) => s.id === id)!;
export const runnersOf = (w: World) => w.players.filter((p) => p.role === "hider");
/** A live runner standing on the floor (not on a connector/in a cab) within r of the spot. */
export const atSpot = (p: Player, s: Spot, r = s.r) => p.alive && p.role === "hider" && !p.conn && !p.cab && p.floor === s.floor && Math.hypot(p.x - s.x, p.z - s.z) <= r;
export const itemOf = (w: World, id: string | null): ItemState | undefined => (id ? w.mall!.items.find((i) => i.id === id) : undefined);

export function awardDigits(w: World, n: number) {
  const m = w.mall!;
  for (let i = 0; i < n && m.digits < m.code.length; i++) { m.digits++; m.fx.push({ type: "digit", index: m.digits - 1 }); }
}
export const giveBoost = (p: Player) => { p.boostToken = true; };
export function pickUp(w: World, p: Player, it: ItemState) {
  it.carrier = p.id; it.loose = false; it.looseT = 0; p.item = it.id; it.floor = p.floor; it.x = p.x; it.z = p.z;
  w.mall!.fx.push({ type: "itemPickup", item: it.id, by: p.id });
}
export function dropItem(w: World, p: Player) {
  const it = itemOf(w, p.item); p.item = null;
  if (!it) return;
  it.carrier = null; it.loose = true; it.looseT = 0; it.floor = p.floor; it.x = p.x; it.z = p.z;
  w.mall!.fx.push({ type: "itemDrop", item: it.id, by: p.id });
}
export const finishMission = (w: World, m: MissionState) => { m.status = "done"; m.progress = 1; w.mall!.fx.push({ type: "missionDone", id: m.id }); };

export interface MissionImpl {
  init(w: World, def: MissionDef, m: MissionState): void;
  update(w: World, def: MissionDef, m: MissionState, dt: number): void;
  target(w: World, def: MissionDef, m: MissionState): { floor: number; x: number; z: number } | null;
}
