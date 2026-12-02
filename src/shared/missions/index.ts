import type { MissionKind } from "./types";
import { holdStation } from "./holdStation";
import { runningBall } from "./runningBall";
import type { MissionImpl } from "./util";

/** Kinds without an impl stay locked (Stage 2 adds them here). */
export const MISSION_IMPLS: Partial<Record<MissionKind, MissionImpl>> = { runningBall, holdStation };
export { sliceMissions } from "./defs";
