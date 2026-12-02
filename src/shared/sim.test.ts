import { describe, it, expect } from "vitest";
import { botInput, canRip, collide, createWorld, MODE_ORDER, step, T, threatOf, type Input, type Mode, type Personality, type World } from "./game";

const DT = 1 / 60;
const inp = (o: Partial<Input> = {}): Input => ({ moveX: 0, moveZ: 0, yaw: 0, sprint: false, rip: false, dodge: false, struggle: false, ...o });
const roster = (n: number, bots = true) => Array.from({ length: n }, (_, i) => ({ id: i === 0 ? "a" : i === 1 ? "b" : "p" + i, name: "P" + i, isBot: bots || i > 0 }));
/** a directly behind b, both facing -Z, everyone else parked far away. */
const duel = (n = 3, mode: Mode = "ffa") => {
  const world = createWorld(mode, roster(n), 3);
  const [a, b] = world.players;
  a.x = 0; a.z = 0; b.x = 0; b.z = -1; a.yaw = 0; b.yaw = 0;
  world.players.slice(2).forEach((p, i) => { p.x = -18 + i * 3; p.z = 14; });
  return { world, a, b };
};
const run = (world: World, secs: number, f: (t: number) => Record<string, Input>) => {
  const n = Math.round(secs / DT);
  for (let i = 0; i < n; i++) { const m = new Map(Object.entries(f(i * DT))); step(world, m, DT); }
};

describe("determinism (M6)", () => {
  const sim = (seed: number) => {
    const world = createWorld("ffa", Array.from({ length: 10 }, (_, i) => ({ id: "b" + i, name: "B" + i, isBot: true })), seed);
    for (let i = 0; i < 1500; i++) {
      const m = new Map<string, Input>();
      for (const p of world.players) if (p.alive) m.set(p.id, botInput(world, p, DT));
      step(world, m, DT);
    }
    return JSON.stringify(world);
  };
  it("same seed + inputs => identical world; different seed differs", () => {
    expect(sim(42)).toBe(sim(42));
    expect(sim(42)).not.toBe(sim(43));
  });
});

describe("movement (M1)", () => {
  it("reaches full speed in ~0.1 s and stops in ~0.06 s", () => {
    const { world, a } = duel();
    a.x = -10; a.z = 5; a.yaw = -Math.PI / 2; // facing +X
    run(world, 0.1 + 1e-6, () => ({ a: inp({ moveZ: 1, yaw: a.yaw }) }));
    expect(Math.hypot(a.vx, a.vz)).toBeCloseTo(T.walkSpeed, 3);
    run(world, 0.03, () => ({ a: inp({ yaw: a.yaw }) }));
    expect(Math.hypot(a.vx, a.vz)).toBeGreaterThan(0.1);
    run(world, 0.04, () => ({ a: inp({ yaw: a.yaw }) }));
    expect(Math.hypot(a.vx, a.vz)).toBeLessThan(1e-6);
  });
  it("slides along a shelf instead of snagging on it", () => {
    const { world, a } = duel();
    const shelf = world.map.find((b) => b.h === 2)!; // x -13..., z -7, w 5.5, d 1.2
    a.x = shelf.x - 3.6; a.z = shelf.z + 2.5; a.yaw = -Math.PI / 4 + Math.PI; // aim diagonally at the shelf's south face... then slide
    const startX = a.x;
    // walk toward +X while pressing slightly into the wall (-Z): pure wall-hugging
    a.yaw = 0;
    run(world, 1.5, () => ({ a: inp({ moveX: 1, moveZ: 0.3, yaw: 0 }) }));
    expect(a.x - startX).toBeGreaterThan(3); // kept sliding at >2 m/s
  });
  it("never ends inside a box and never tunnels through walls at dodge speed", () => {
    const { world, a } = duel();
    a.x = 15; a.z = 0; a.yaw = -Math.PI / 2;
    for (let k = 0; k < 40; k++) {
      run(world, 0.1, () => ({ a: inp({ moveZ: 1, sprint: true, dodge: k % 3 === 0, yaw: -Math.PI / 2 }) }));
      const p = { x: a.x, z: a.z }; collide(world.map, p);
      expect(Math.hypot(p.x - a.x, p.z - a.z)).toBeLessThan(1e-6);
      expect(a.x).toBeLessThan(world.bounds.w / 2);
    }
  });
});

describe("dodge (M3)", () => {
  it("i-frames 0.2 s, cooldown 1.2 s, input buffered", () => {
    const { world, a, b } = duel();
    expect(canRip(world, a, b)).toBe(true);
    step(world, new Map([["b", inp({ dodge: true })]]), DT);
    expect(b.dodgeT).toBeGreaterThan(0);
    expect(world.events.some((e) => e.type === "dodge")).toBe(true);
    b.x = 0; b.z = -1; // dash moved b; put it back to test the i-frame in isolation
    expect(canRip(world, a, b)).toBe(false);
    run(world, 0.2 + DT, () => ({ b: inp() }));
    expect(b.dodgeT).toBe(0); b.x = 0; b.z = -1; expect(canRip(world, a, b)).toBe(true);
    expect(b.dodgeCd).toBeGreaterThan(0.9); expect(b.dodgeCd).toBeLessThanOrEqual(1.0 + 1e-6);
    // a press ~0.09 s before the cooldown ends is buffered and fires when it ends
    run(world, 0.9, () => ({ b: inp() }));
    expect(b.stats.dodges).toBe(1);
    step(world, new Map([["b", inp({ dodge: true })]]), DT);
    expect(b.dodgeT).toBe(0);
    run(world, 0.15, () => ({ b: inp({ dodge: true }) })); // held: no further edges
    expect(b.stats.dodges).toBe(2);
  });
  it("dodging mid-rip saves the victim and whiffs the attacker (0.25 s recovery)", () => {
    const { world, a, b } = duel();
    run(world, 0.1, () => ({ a: inp({ rip: true }), b: inp() }));
    expect(a.ripProgress).toBeGreaterThan(0);
    step(world, new Map([["a", inp({ rip: true })], ["b", inp({ dodge: true })]]), DT);
    expect(world.events.some((e) => e.type === "ripWhiff")).toBe(true);
    expect(a.recoverT).toBeGreaterThan(0.2);
    expect(b.alive).toBe(true);
    run(world, 0.3, () => ({ a: inp({ rip: true }), b: inp() }));
    expect(a.recoverT).toBe(0);
  });
  it("a rip pressed with nobody there whiffs after the buffer and locks you out 0.25 s", () => {
    const { world, a, b } = duel(); b.x = 10; b.z = 5;
    run(world, 0.2, () => ({ a: inp({ rip: true }) }));
    expect(a.stats.whiffs).toBe(1); expect(a.recoverT).toBeGreaterThan(0);
  });
});

describe("sprint stamina (M4)", () => {
  it("3 s of sprint, then walk speed for 1 s, regen after 0.7 s delay over 2 s", () => {
    const { world, a } = duel(); a.x = -18; a.z = 5;
    const go = (secs: number, sprint: boolean) => run(world, secs, (t) => ({ a: inp({ moveZ: 1, sprint, yaw: Math.sin(t * 0.5) > 0 ? 0 : Math.PI }) }));
    go(2.9, true); expect(a.stamina).toBeGreaterThan(0); expect(Math.hypot(a.vx, a.vz)).toBeCloseTo(T.sprintSpeed, 1);
    go(0.15, true); expect(a.stamina).toBe(0); expect(a.exhaustT).toBeGreaterThan(0.8);
    go(0.1, true); expect(Math.hypot(a.vx, a.vz)).toBeLessThanOrEqual(T.walkSpeed + 1e-6);
    run(world, 0.5, () => ({ a: inp() })); expect(a.stamina).toBe(0); // regen delay (0.7 s from exhaustion)
    run(world, 0.3 + 2, () => ({ a: inp() })); expect(a.stamina).toBeCloseTo(1, 1);
  });
});

describe("staged tear + struggle", () => {
  it("emits ripStart then stage 1 and 2 events and exposes victim tearProgress", () => {
    const { world, a, b } = duel();
    const seen: string[] = [];
    for (let i = 0; i < 40 && b.alive; i++) {
      step(world, new Map([["a", inp({ rip: true })]]), DT);
      for (const e of world.events) seen.push(e.type + (e.stage ?? ""));
      if (i === 8) expect(b.tearProgress).toBeGreaterThan(0.3);
    }
    expect(seen.filter((s) => s.startsWith("rip"))).toEqual(["ripStart", "ripStaged1", "ripStaged2", "rip"]);
    expect(b.alive).toBe(false);
  });
  it("each struggle press rolls progress back 0.12 s, 0.15 s lockout, +0.25 s total cap", () => {
    const { world, a, b } = duel();
    run(world, 0.25, () => ({ a: inp({ rip: true }) }));
    const p0 = a.ripProgress;
    step(world, new Map([["a", inp({ rip: true })], ["b", inp({ struggle: true })]]), DT);
    expect(a.ripProgress).toBeCloseTo(p0 + DT - T.struggleBack, 5);
    // immediate re-press (new edge) is locked out
    step(world, new Map([["a", inp({ rip: true })], ["b", inp()]]), DT);
    const p1 = a.ripProgress;
    step(world, new Map([["a", inp({ rip: true })], ["b", inp({ struggle: true })]]), DT);
    expect(a.ripProgress).toBeCloseTo(p1 + DT, 5);
    // mash for a long time: total delay is capped
    let t = 0; const t0 = world.time;
    while (b.alive && t < 5) {
      const press = Math.floor(t / 0.2) !== Math.floor((t - DT) / 0.2) && t > 0;
      step(world, new Map([["a", inp({ rip: true })], ["b", inp({ struggle: press })]]), DT); t += DT;
    }
    expect(b.alive).toBe(false);
    expect(world.time - t0 + 0.25 + 3 * DT).toBeLessThan(T.ripTime + T.struggleCap + 0.25 + 1e-6);
    expect(a.struggleBonus).toBeLessThanOrEqual(T.struggleCap + 1e-9);
  });
});

describe("back-warning", () => {
  it("level 1 within 6 m in the rear arc, level 2 within 3 m; none in front, none through walls", () => {
    const world = createWorld("ffa", [{ id: "a", name: "A", isBot: false }, { id: "b", name: "B", isBot: true }], 5);
    const [me, h] = world.players;
    me.x = 0; me.z = 0; me.yaw = 0; // facing -Z, back is +Z
    h.x = 0; h.z = 5; expect(threatOf(world, me)?.level).toBe(1);
    h.z = 2.5; expect(threatOf(world, me)?.level).toBe(2);
    h.z = 7; expect(threatOf(world, me)).toBeNull();
    h.z = -3; expect(threatOf(world, me)).toBeNull(); // in front
    h.x = 0; h.z = 4; step(world, new Map(), DT);
    expect(world.events.some((e) => e.type === "warn" && e.victim === "a" && e.level === 1)).toBe(true);
    // wall between: shelf at z=-7 (x -15.75..-10.25)
    const shelf = world.map.find((b) => b.h === 2)!;
    me.x = shelf.x; me.z = shelf.z - 2; me.yaw = Math.PI; // back toward +Z? yaw PI faces +Z, back is -Z... so hostile at -Z behind the wall
    h.x = shelf.x; h.z = shelf.z - 5; me.yaw = 0; // back is +Z; hostile must be at +Z behind the shelf
    me.z = shelf.z - 2; h.z = shelf.z + 2; // shelf (z-0.6..+0.6) between them, 4 m apart
    expect(threatOf(world, me)).toBeNull();
  });
  it("emits a level-0 clear event when the threat leaves", () => {
    const world = createWorld("ffa", [{ id: "a", name: "A", isBot: false }, { id: "b", name: "B", isBot: true }], 5);
    const [me, h] = world.players; me.x = 0; me.z = 0; me.yaw = 0; h.x = 0; h.z = 4;
    step(world, new Map(), DT); h.z = 12; step(world, new Map(), DT);
    expect(world.events.find((e) => e.type === "warn")?.level).toBe(0);
  });
});

describe("bots", () => {
  const stats = (seed: number, personalities: Personality[], secs = 180) => {
    const world = createWorld("ffa", Array.from({ length: 10 }, (_, i) => ({ id: "b" + i, name: "B" + i, isBot: true })), seed);
    world.players.forEach((p, i) => { p.personality = personalities[i % personalities.length]; });
    for (let i = 0; i < secs * 30 && !world.over; i++) {
      const m = new Map<string, Input>();
      for (const p of world.players) if (p.alive) m.set(p.id, botInput(world, p, 1 / 30));
      step(world, m, 1 / 30);
    }
    return world;
  };
  it("personalities are observably distinct (coward flee time > 2x hunter) and reaction delays are 150-400 ms", () => {
    const tot: Record<Personality, { flee: number; hunt: number; n: number }> = { coward: { flee: 0, hunt: 0, n: 0 }, hunter: { flee: 0, hunt: 0, n: 0 }, traitor: { flee: 0, hunt: 0, n: 0 } };
    for (let seed = 1; seed <= 16; seed++) {
      const w = stats(seed, ["coward", "hunter", "traitor"]);
      for (const p of w.players) {
        const s = tot[p.personality]; s.flee += p.stats.fleeT; s.hunt += p.stats.huntT; s.n++;
        expect(p.reactionT).toBeGreaterThanOrEqual(0.15); expect(p.reactionT).toBeLessThanOrEqual(0.4);
      }
    }
    const f = (k: Personality) => tot[k].flee / tot[k].n, h = (k: Personality) => tot[k].hunt / tot[k].n;
    console.log("avg flee", f("coward").toFixed(1), f("traitor").toFixed(1), f("hunter").toFixed(1), "avg hunt", h("coward").toFixed(1), h("traitor").toFixed(1), h("hunter").toFixed(1));
    expect(f("coward")).toBeGreaterThan(2 * f("hunter"));
    expect(h("hunter") / f("hunter")).toBeGreaterThan(h("coward") / f("coward")); // hunters hunt more per second spent fleeing (raw hunt time is dominated by round length)
  });
  it("mistakes happen but never more than one per 20 s per bot", () => {
    let total = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const w = stats(seed, ["hunter", "coward", "traitor"], 120);
      for (const p of w.players) { total += p.stats.mistakes; expect(p.stats.mistakes).toBeLessThanOrEqual(Math.floor(w.time / T.mistakeSpacing) + 1); }
    }
    expect(total).toBeGreaterThan(0);
  });
});

describe("all 7 modes finish with bots (seeded, 60 Hz)", () => {
  for (const mode of MODE_ORDER) {
    it(mode, () => {
      const world = createWorld(mode, Array.from({ length: 10 }, (_, i) => ({ id: "b" + i, name: "B" + i, isBot: true })), 21);
      let n = 0, evs = 0;
      while (!world.over && n < 700 * 60) {
        const m = new Map<string, Input>();
        for (const p of world.players) if (p.alive) m.set(p.id, botInput(world, p, DT));
        step(world, m, DT); evs += world.events.length; n++;
      }
      expect(world.over).toBe(true); expect(evs).toBeGreaterThan(0);
    });
  }
});

describe("src/shared stays deterministic", () => {
  it("contains no Math.random or Date.now", async () => {
    const fs = await import("node:fs"); const path = await import("node:path");
    const dir = path.dirname(new URL(import.meta.url).pathname);
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".ts") && !x.endsWith(".test.ts"))) {
      const src = fs.readFileSync(path.join(dir, f), "utf8");
      expect(src, f).not.toMatch(/Math\.random|Date\.now|performance\.now/);
    }
  });
});

describe("bot navigation (jail wedge + stuck detector)", () => {
  const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
  it("teams mode, 10 bots, 12 seeds: rounds finish before the limit and no living bot is stationary > 20 s", () => {
    const fails: string[] = [];
    for (const seed of SEEDS) {
      const world = createWorld("teams", Array.from({ length: 10 }, (_, i) => ({ id: "b" + i, name: "B" + i, isBot: true })), seed);
      const anchor = new Map(world.players.map((p) => [p.id, { x: p.x, z: p.z, t: 0 }]));
      let worst = 0;
      while (!world.over && world.time < 400) {
        const m = new Map<string, Input>();
        for (const p of world.players) if (p.alive) m.set(p.id, botInput(world, p, DT));
        step(world, m, DT);
        for (const p of world.players) {
          const a = anchor.get(p.id)!;
          if (!p.alive || Math.hypot(p.x - a.x, p.z - a.z) > 0.5) { a.x = p.x; a.z = p.z; a.t = world.time; }
          else worst = Math.max(worst, world.time - a.t);
        }
      }
      if (!world.over || (world.timeLimit !== null && world.time >= world.timeLimit - 0.1) && !world.winners.length) fails.push(`seed ${seed}: over=${world.over} t=${world.time.toFixed(0)}`);
      if (worst > 20) fails.push(`seed ${seed}: stationary ${worst.toFixed(0)} s`);
    }
    expect(fails).toEqual([]);
  }, 120_000);

  it("goals inside the jail are routed through the door gap", async () => {
    const { routeTo } = await import("./bots");
    const world = createWorld("teams", roster(4), 1);
    const b = world.players[0]; b.x = 10; b.z = -10;
    expect(routeTo(world, b, world.jail[0], world.jail[1])).toEqual([world.jail[0], world.jail[1] + 4.4]);
    b.x = world.jail[0]; b.z = world.jail[1] + 4;
    expect(routeTo(world, b, world.jail[0], world.jail[1])).toEqual(world.jail);
  });
});
