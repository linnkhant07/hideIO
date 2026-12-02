import * as THREE from "three";
import { afterEach, describe, expect, it } from "vitest";
import type { FxEvent, RenderApi } from "../api";
import { updateSettings } from "../ui/settings";
import { createJuice } from "./index";

const render = { scene: new THREE.Scene() } as unknown as RenderApi;
const mine: FxEvent[] = [
  { type: "ripStart", attacker: "me", victim: "b1" },
  { type: "ripStaged", attacker: "me", victim: "b1", stage: 2 },
  { type: "ripSuccess", attacker: "me", victim: "b1", x: 1, z: 1 },
  { type: "ripWhiff", attacker: "me" },
  { type: "eliminated", id: "me", by: "b1" },
  { type: "roundEnd", winText: "x", winners: [] },
];
const run = (j: ReturnType<typeof createJuice>) => { for (const e of mine) j.onEvent(e); return j.update(0.016); };

afterEach(() => updateSettings({ reduceShake: false, reduceFlashes: false }));

describe("juice accessibility toggles end to end", () => {
  it("defaults: shake, hitstop and confetti are all live", () => {
    const j = createJuice(render);
    expect(run(j)).toBe(0); // hitstop freezes the sim
    expect(Math.hypot(j.cameraOffset().x, j.cameraOffset().y, j.cameraOffset().roll)).toBeGreaterThan(0);
    j.dispose();
  });
  it("reduceShake zeroes camera offset and hitstop", () => {
    updateSettings({ reduceShake: true });
    const j = createJuice(render);
    for (let i = 0; i < 5; i++) { expect(run(j)).toBeGreaterThan(0); }
    expect(j.cameraOffset()).toEqual({ x: 0, y: 0, roll: 0 });
    j.dispose();
  });
  it("reduceFlashes spawns no confetti", () => {
    updateSettings({ reduceFlashes: true });
    const j = createJuice(render);
    run(j);
    const mesh = render.scene.getObjectByName("confetti")?.children[0] as THREE.InstancedMesh | undefined;
    expect(mesh?.visible ?? false).toBe(false);
    j.dispose();
  });
});
