import { describe, expect, it } from "vitest";
import { createShake, SHAKE_DECAY, SHAKE_MAX_POS, SHAKE_MAX_ROLL } from "./shake";

describe("shake", () => {
  it("is zero with no trauma", () => {
    const s = createShake();
    expect(s.offset()).toEqual({ x: 0, y: 0, roll: 0 });
  });
  it("decays trauma at 1.6/s and clamps to [0,1]", () => {
    const s = createShake();
    s.add(5);
    expect(s.trauma).toBe(1);
    s.update(0.25);
    expect(s.trauma).toBeCloseTo(1 - SHAKE_DECAY * 0.25, 6);
    s.update(10);
    expect(s.trauma).toBe(0);
  });
  it("offset scales with trauma squared and stays within the position/roll caps", () => {
    const at = (trauma: number) => { const s = createShake(); s.add(trauma); s.update(0.01); return { o: s.offset(), tr: s.trauma }; };
    const hi = at(0.8), lo = at(0.4);
    expect(lo.o.x / hi.o.x).toBeCloseTo((lo.tr / hi.tr) ** 2, 6);
    expect(lo.o.roll / hi.o.roll).toBeCloseTo((lo.tr / hi.tr) ** 2, 6);
    const s = createShake(); let mp = 0, mr = 0;
    for (let i = 0; i < 3000; i++) { s.add(1); s.update(0.0007); const o = s.offset(); mp = Math.max(mp, Math.abs(o.x), Math.abs(o.y)); mr = Math.max(mr, Math.abs(o.roll)); }
    expect(mp).toBeLessThanOrEqual(SHAKE_MAX_POS);
    expect(mr).toBeLessThanOrEqual(SHAKE_MAX_ROLL);
    expect(mp).toBeGreaterThan(SHAKE_MAX_POS * 0.5);
  });
  it("actually varies over time while shaking", () => {
    const s = createShake(); s.add(1);
    const xs = new Set<number>();
    for (let i = 0; i < 20; i++) { s.update(0.001); xs.add(s.offset().x); }
    expect(xs.size).toBeGreaterThan(10);
  });
  it("accessibility: reduce-shake zeroes the offset even at full trauma", () => {
    let reduced = true;
    const s = createShake(() => reduced);
    s.add(1);
    for (let i = 0; i < 50; i++) { s.update(0.005); expect(s.offset()).toEqual({ x: 0, y: 0, roll: 0 }); }
    reduced = false;
    s.add(1);
    expect(Math.abs(s.offset().x) + Math.abs(s.offset().y) + Math.abs(s.offset().roll)).toBeGreaterThan(0);
  });
});
