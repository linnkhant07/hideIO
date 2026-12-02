import { wrapAngle } from "../shared/map";

/**
 * Sim bearing (rad from the player's facing, POSITIVE = threat on the LEFT) -> HUD bearing
 * (0 = ahead, +PI/2 = right, PI = behind, relative to the current view; `viewYawOffset` = PI while looking back).
 */
export const toHudBearing = (simBearing: number, viewYawOffset = 0): number => wrapAngle(viewYawOffset - simBearing);
