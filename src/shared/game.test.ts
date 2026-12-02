import { describe, it, expect } from "vitest";
import { createWorld, canRip, step, hasLOS, botInput, MODE_ORDER, T, type Input, type Mode, type World } from "./game";

const names = (n = 2) => Array.from({ length: n }, (_, i) => ({ id: i === 0 ? "a" : i === 1 ? "b" : "p" + i, name: "P" + i, isBot: i > 0 }));
const idle = (yaw = 0, rip = false): Input => ({ moveX: 0, moveZ: 0, yaw, sprint: false, rip, dodge: false, struggle: false });
/** a stands directly behind b, both facing -Z. */
const duel = (mode: Mode, n = 2) => {
  const world = createWorld(mode, names(n), 7);
  const [a, b] = world.players;
  a.x = 0; a.z = 0; b.x = 0; b.z = -1; a.yaw = 0; b.yaw = 0;
  world.players.slice(2).forEach((p, i) => { p.x = -18 + i * 3; p.z = 14; });
  return { world, a, b };
};
const ripFor = (world: World, ids: string[], secs = 0.6) => {
  const inp = new Map<string, Input>();
  for (const p of world.players) inp.set(p.id, idle(p.yaw, ids.includes(p.id)));
  for (let t = 0; t < secs; t += 0.05) step(world, inp, 0.05);
};

describe("rip geometry", () => {
  it("rips from behind, not from the front, range, or facing away", () => {
    const { world, a, b } = duel("ffa");
    expect(canRip(world, a, b)).toBe(true);
    b.yaw = Math.PI; expect(canRip(world, a, b)).toBe(false);
    b.yaw = 0; b.z = -5; expect(canRip(world, a, b)).toBe(false);
    b.z = -1; a.yaw = Math.PI; expect(canRip(world, a, b)).toBe(false);
  });
  it("walls block line of sight", () => {
    const { world } = duel("ffa"); expect(hasLOS(world.map, -13, 20, -13, -20)).toBe(false);
  });
  it("needs a held grab", () => {
    const { world, b } = duel("ffa");
    ripFor(world, ["a"], 0.1); expect(b.alive).toBe(true);
    ripFor(world, ["a"], 0.5); expect(b.alive).toBe(false);
  });
});

describe("modes", () => {
  it("ffa: last tag standing wins", () => {
    const { world } = duel("ffa"); ripFor(world, ["a"]);
    expect(world.over).toBe(true); expect(world.winners).toEqual(["a"]);
  });
  it("oneSided: chasers can't be ripped; hiders can't rip", () => {
    const { world, a, b } = duel("oneSided", 10);
    a.role = "hider"; b.role = "chaser"; expect(canRip(world, a, b)).toBe(false);
    a.role = "chaser"; b.role = "hider"; expect(canRip(world, a, b)).toBe(true);
  });
  it("oneSided: hiders win on timeout", () => {
    const { world } = duel("oneSided", 10);
    world.players.forEach((p, i) => { p.x = -18 + (i % 5) * 8; p.z = i < 5 ? 14 : -13; });
    world.time = world.timeLimit! - 0.01; step(world, new Map(), 0.1);
    expect(world.over).toBe(true); expect(world.winText).toMatch(/hiders survived/);
  });
  it("oneVsAll: human is the faster chaser", () => {
    const world = createWorld("oneVsAll", names(10));
    expect(world.players[0].role).toBe("chaser"); expect(world.players[0].speedMul).toBeGreaterThan(1);
  });
  it("teams: ripping a teammate knocks the ripper out and drops no win", () => {
    const { world, a, b } = duel("teams", 4);
    a.team = 1; b.team = 1; ripFor(world, ["a"]);
    expect(a.alive).toBe(false); expect(b.alive).toBe(true);
  });
  it("teams: rip an enemy, carry the torn tag to the jail, teammate is revived", () => {
    const { world, a, b } = duel("teams", 4);
    const [, , c, d] = world.players;
    a.team = 1; b.team = 2; c.team = 1; d.team = 2;
    c.x = 3; c.z = 0; // c is a's teammate (team 1) standing nearby
    ripFor(world, ["a"]); // a rips b
    expect(b.alive).toBe(false); expect(world.dropped.length).toBe(1);
    // b is on team 2; a (team 1) can't pick it up, d (team 2) can: put d on the tag
    d.x = world.dropped[0].x; d.z = world.dropped[0].z; step(world, new Map(), 0.05);
    expect(d.carry).toBe("b");
    d.x = world.jail[0]; d.z = world.jail[1]; step(world, new Map(), 0.05);
    expect(b.alive).toBe(true); expect(b.protectedT).toBeGreaterThan(0); expect(d.carry).toBeNull();
  });
  it("zombie: zombies convert humans, humans only rip the parent", () => {
    const world = createWorld("zombie", names(4));
    const [a, b, c, d] = world.players;
    a.role = "human"; a.team = 1; b.role = "human"; b.team = 1; c.role = "parent"; c.team = 2; d.role = "zombie"; d.team = 2;
    for (const p of [a, b, c, d]) { p.yaw = 0; }
    a.x = 0; a.z = 0; b.x = 0; b.z = -1; c.x = -10; c.z = 8; d.x = 10; d.z = 8;
    expect(canRip(world, a, b)).toBe(false); // human can't rip human
    d.x = 0; d.z = 1; d.yaw = Math.PI; // zombie behind... put zombie behind a, facing -Z
    d.yaw = 0; a.x = 0; a.z = 0; d.x = 0; d.z = 1;
    expect(canRip(world, d, a)).toBe(true);
    ripFor(world, ["p3"]);
    expect(a.role).toBe("zombie"); expect(a.alive).toBe(true); expect(a.tagOn).toBe(false);
  });
  it("zombie: humans win by ripping the parent", () => {
    const world = createWorld("zombie", names(3));
    const [a, b, c] = world.players;
    a.role = "human"; a.team = 1; b.role = "parent"; b.team = 2; c.role = "human"; c.team = 1;
    a.x = 0; a.z = 0; b.x = 0; b.z = -1; a.yaw = 0; b.yaw = 0; c.x = -18; c.z = 14;
    ripFor(world, ["a"]);
    expect(world.over).toBe(true); expect(world.winners).toContain("a");
  });
  it("spy: innocents win when the spy is ripped; spy wins when last", () => {
    const { world, a, b } = duel("spy", 3);
    a.role = "innocent"; a.team = 1; b.role = "spy"; b.team = 2; world.players[2].role = "innocent"; world.players[2].team = 1;
    ripFor(world, ["a"]); expect(world.winText).toMatch(/Innocents win/);
    const w2 = duel("spy", 2); w2.a.role = "spy"; w2.a.team = 2; w2.b.role = "innocent"; w2.b.team = 1;
    ripFor(w2.world, ["a"]); expect(w2.world.winText).toMatch(/spy .* wins/);
  });
  it("specials: double tag survives one rip; trap knocks the ripper out", () => {
    const { world, a, b } = duel("specials", 4);
    for (const p of world.players) { p.tagType = "normal"; p.lives = 1; }
    b.tagType = "double"; b.lives = 2;
    ripFor(world, ["a"], 0.5); expect(b.alive).toBe(true); expect(b.lives).toBe(1);
    b.protectedT = 0; ripFor(world, ["a"], 0.5); expect(b.alive).toBe(false);
    const t = duel("specials", 4); t.b.tagType = "trap";
    for (const p of t.world.players) if (p !== t.b) p.tagType = "normal";
    ripFor(t.world, ["a"], 0.5); expect(t.a.alive).toBe(false); expect(t.b.alive).toBe(true);
  });
});

describe("bot simulation (every mode finishes)", () => {
  for (const mode of MODE_ORDER) {
    it(mode, () => {
      const world = createWorld(mode, Array.from({ length: 10 }, (_, i) => ({ id: "b" + i, name: "B" + i, isBot: true })), 11);
      let t = 0; let evs = 0;
      while (!world.over && t < 700) {
        const inputs = new Map<string, Input>();
        for (const p of world.players) if (p.alive) inputs.set(p.id, botInput(world, p, 1 / 30));
        step(world, inputs, 1 / 30); evs += world.events.length; t += 1 / 30;
      }
      console.log(`${mode}: ${t.toFixed(0)}s, events=${evs}, ${world.winText}`);
      expect(world.over).toBe(true);
      expect(evs).toBeGreaterThan(0);
    });
  }
});
void T;
