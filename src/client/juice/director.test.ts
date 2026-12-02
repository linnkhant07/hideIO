import { describe, expect, it } from "vitest";
import { createDirector, REACTION_DURATION, REACTION_SCALE } from "./director";

describe("director", () => {
  it("runs a 1.2s 0.4x reaction when the local player is eliminated", () => {
    const d = createDirector("me");
    d.onEvent({ type: "ripSuccess", attacker: "a", victim: "me", x: 1, z: 2 });
    d.onEvent({ type: "eliminated", id: "me", by: "a" });
    expect(d.reaction().active).toBe(true);
    expect(d.update(0.016)).toBe(REACTION_SCALE);
    let t = 0.016;
    while (t < REACTION_DURATION + 0.05) { d.update(0.016); t += 0.016; }
    expect(d.reaction().active).toBe(false);
    expect(d.update(0.016)).toBe(1);
  });
  it("ignores eliminations that do not involve the local player", () => {
    const d = createDirector("me");
    d.onEvent({ type: "eliminated", id: "x", by: "y" });
    expect(d.update(0.016)).toBe(1);
  });
  it("skip works after the grace period, not instantly", () => {
    const d = createDirector("me");
    d.onEvent({ type: "eliminated", id: "me", by: null });
    d.skip();
    expect(d.reaction().active).toBe(true);
    d.update(0.1); d.update(0.1); d.skip();
    expect(d.reaction().active).toBe(false);
  });
  it("slow-mo on the last rip of a round (roundEnd right after ripSuccess)", () => {
    const d = createDirector("me");
    d.onEvent({ type: "ripSuccess", attacker: "a", victim: "b", x: 0, z: 0 });
    d.onEvent({ type: "roundEnd", winText: "x", winners: ["a"] });
    expect(d.reaction().final).toBe(true);
    expect(d.update(0.016)).toBe(REACTION_SCALE);
  });
});
