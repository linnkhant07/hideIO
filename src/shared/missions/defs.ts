import type { LevelGeometry } from "../level/types";
import type { MissionDef } from "./types";

const intel = { onOpen: true, onWork: true, alarmEverySec: 0, alarmErrorM: 0, exact: false };

/** Slice mission set (runningBall + holdStation). Add the other 6 kinds here + register an impl in missions/index.ts. */
export function sliceMissions(level: LevelGeometry): MissionDef[] {
  return [
    {
      id: "ball", kind: "runningBall", title: "Running Ball", blurb: "Search the shops for hidden balls and deliver 4 of 6 to the rack on the plaza.", icon: "ball",
      opensAt: 0, reward: { digits: 1, boostToken: true, freeJailed: false }, intel,
      params: { kind: "runningBall", balls: 6, needed: 4, searchSec: 1.2, searchR: 1.4, rackSpot: "ball_rack", hideSpots: level.spots.filter((s) => s.kind === "ballHide").map((s) => s.id), looseResetSec: 25, pulseR: 15 },
    },
    {
      id: "station", kind: "holdStation", title: "Hold the Station", blurb: "Hold F on the console for 30 seconds. Two runners are twice as fast.", icon: "station",
      opensAt: 0, reward: { digits: 1, boostToken: false, freeJailed: false }, intel,
      params: { kind: "holdStation", spots: ["station_a", "station_b"], needSec: 30, maxHolders: 2, decayPerSec: 0.5, r: 2 },
    },
  ];
}
