import { describe, expect, it } from "vitest";
import { createHitstop, HITSTOP_SUCCESS_MS, HITSTOP_WHIFF_MS } from "./hitstop";

const run = (h: ReturnType<typeof createHitstop>, dt: number, max = 100) => {
  let frozen = 0;
  for (let i = 0; i < max; i++) { if (h.update(dt) === 0) frozen += dt; else break; }
  return frozen;
};

describe("hitstop", () => {
  it("returns 1 (full speed) when idle", () => { expect(createHitstop().update(0.016)).toBe(1); });
  it("freezes ~50ms on success and ~30ms on whiff", () => {
    const a = createHitstop(); a.trigger(HITSTOP_SUCCESS_MS);
    expect(run(a, 0.005)).toBeCloseTo(0.05, 2);
    const b = createHitstop(); b.trigger(HITSTOP_WHIFF_MS);
    expect(run(b, 0.005)).toBeCloseTo(0.03, 2);
  });
  it("is presentation-only: scale is exactly 0 or 1 and recovers", () => {
    const h = createHitstop(); h.trigger(50);
    expect(h.update(0.016)).toBe(0);
    for (let i = 0; i < 10; i++) h.update(0.016);
    expect(h.update(0.016)).toBe(1);
    expect(h.active).toBe(false);
  });
  it("overlapping triggers take the longer one, not the sum", () => {
    const h = createHitstop(); h.trigger(30); h.trigger(50); h.trigger(30);
    expect(run(h, 0.005)).toBeCloseTo(0.05, 2);
  });
  it("a stalled frame cannot extend the freeze beyond the clamp", () => {
    const h = createHitstop(); h.trigger(50);
    h.update(5); h.update(5);
    expect(h.update(0.016)).toBe(1);
  });
  it("accessibility: disabled hitstop never freezes", () => {
    let on = false;
    const h = createHitstop(() => on);
    h.trigger(50);
    expect(h.update(0.016)).toBe(1);
    on = true; h.trigger(50);
    expect(h.update(0.016)).toBe(0);
    on = false;
    expect(h.update(0.016)).toBe(1);
    expect(h.active).toBe(false);
  });
});
