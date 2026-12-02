import { describe, expect, it } from "vitest";
import { createWorld, threatOf } from "../shared/sim";
import { toHudBearing } from "./bearing";

describe("back-warning bearing (sim positive-left -> HUD positive-right)", () => {
  it("sign flips and wraps", () => {
    expect(toHudBearing(Math.PI / 2)).toBeCloseTo(-Math.PI / 2); // threat on the left => arrow on the left
    expect(toHudBearing(-Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(Math.abs(toHudBearing(Math.PI))).toBeCloseTo(Math.PI); // dead behind stays behind
    expect(toHudBearing(Math.PI, Math.PI)).toBeCloseTo(0);        // looking back: the threat is now ahead of the view
  });
  it("hostile at the rear-left of a player facing -Z gives a negative HUD bearing", () => {
    const w = createWorld("ffa", [{ id: "me", name: "me", isBot: false }, { id: "o", name: "o", isBot: true }], 1);
    const [me, o] = w.players;
    me.x = 0; me.z = 0; me.yaw = 0; o.x = -3; o.z = 3; // facing -Z: behind is +Z, left is -X
    const th = threatOf(w, me);
    expect(th).not.toBeNull();
    expect(th!.bearing).toBeGreaterThan(0);          // sim: positive = left
    expect(toHudBearing(th!.bearing)).toBeLessThan(0); // HUD: negative = left
  });
});
