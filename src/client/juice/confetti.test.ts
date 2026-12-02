import { describe, expect, it } from "vitest";
import { CONFETTI_POOL, createConfetti } from "./confetti";

describe("confetti", () => {
  it("never exceeds the 300 pool and reuses slots", () => {
    const c = createConfetti();
    c.burst(0, 1, 0, 200); c.burst(0, 1, 0, 200);
    expect(c.aliveCount).toBeLessThanOrEqual(CONFETTI_POOL);
    expect(c.group.children.length).toBe(1);
  });
  it("all particles expire", () => {
    const c = createConfetti();
    c.burst(0, 1, 0, 100);
    for (let i = 0; i < 400; i++) c.update(0.016);
    expect(c.aliveCount).toBe(0);
  });
  it("reduce-flashes spawns no particles at all", () => {
    const c = createConfetti(() => true);
    c.burst(0, 1, 0, 300);
    expect(c.aliveCount).toBe(0);
    expect(c.group.children[0].visible).toBe(false);
  });
});
