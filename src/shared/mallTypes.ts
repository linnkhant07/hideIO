// Mall-mode world state (plain, serialisable). Derived caches (collision boxes, nav tables) live outside World.
import type { FloorId, LevelData } from "./level/types";
import type { ItemState, MissionDef, MissionState } from "./missions/types";

export type CabDoors = "open" | "closed" | "moving";
export interface CabState {
  id: string; floorF: number; phase: "idle" | "moving" | "opening" | "open" | "closing" | "wait"; t: number;
  queue: FloorId[]; target: FloorId; dir: number;
}
export type MallFx =
  | { type: "missionOpen" | "missionDone"; id: string }
  | { type: "itemPickup" | "itemDrop"; item: string; by: string }
  | { type: "digit"; index: number }
  | { type: "alarm"; floor: FloorId; x: number; z: number }
  | { type: "elevatorDing"; id: string; floor: FloorId }
  | { type: "jailbreak" } | { type: "pa"; text: string; floor: FloorId | null }
  | { type: "released" } | { type: "tagged"; id: string };
export type Outcome = "escape" | "survive" | "catchers";
export interface MallState {
  level: LevelData; defs: MissionDef[]; missions: MissionState[]; items: ItemState[]; cabs: CabState[];
  code: number[]; digits: number;         // code length = digits needed; digits = revealed count
  releaseAt: number; roundTime: number; catchWinAlive: number;
  exit: { progress: number; need: number; holders: string[]; announced: boolean };
  outcome: Outcome | null; fx: MallFx[]; pa: string | null; paT: number;
}
