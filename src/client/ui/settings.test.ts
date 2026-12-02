import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, sanitizeSettings } from "./settings";

describe("settings sanitising (corrupt localStorage must never break the game)", () => {
  it("falls back to defaults for junk", () => {
    for (const bad of [null, undefined, 5, "x", [], { master: "loud", quality: "ultra", reduceShake: "yes" }]) expect(sanitizeSettings(bad)).toEqual(DEFAULT_SETTINGS);
  });
  it("clamps ranges and rejects NaN/Infinity", () => {
    const s = sanitizeSettings({ master: 7, sfx: -1, music: NaN, sensitivity: Infinity });
    expect(s.master).toBe(1); expect(s.sfx).toBe(0); expect(s.music).toBe(DEFAULT_SETTINGS.music); expect(s.sensitivity).toBe(DEFAULT_SETTINGS.sensitivity);
    expect(sanitizeSettings({ sensitivity: 99 }).sensitivity).toBe(2.5);
  });
  it("keeps valid booleans", () => {
    expect(sanitizeSettings({ reduceShake: true, reduceFlashes: true, bigWarning: true })).toMatchObject({ reduceShake: true, reduceFlashes: true, bigWarning: true });
  });
});
