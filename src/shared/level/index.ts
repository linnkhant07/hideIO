// Merges sim geometry (mall.geometry.ts) with renderer dressing (mall.dressing.ts, Dev 2) into LevelData.
import * as dressingMod from "./mall.dressing";
import { elevatorPanel, mallGeometry } from "./mall.geometry";
import type { LevelData, LevelDressing } from "./types";

export * from "./types";
export { elevatorPanel, mallGeometry };

const D = dressingMod as unknown as Record<string, unknown>;
const EMPTY: LevelDressing = { shops: [], lights: [], materialsByZone: {}, hdri: "" };
export const mallDressing: LevelDressing = (D.mallDressing ?? D.dressing ?? D.default ?? EMPTY) as LevelDressing;

let cached: LevelData | null = null;
export function getMallLevel(): LevelData {
  return (cached ??= { ...mallGeometry, dressing: mallDressing });
}
