import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CEILING_DB, createEngine, MAX_VOICES } from "./audioEngine";
import { createAudio } from "./index";
import { heartbeatBpm, heartbeatGain } from "./heartbeat";
import { createSfx } from "./sfx";
import { noiseHit, toneHit } from "./synth";

// ---- minimal Web Audio fake: records the graph and lets tests fire `onended` ----
class Param {
  value = 0;
  setValueAtTime() { return this; } linearRampToValueAtTime() { return this; } exponentialRampToValueAtTime() { return this; } setTargetAtTime() { return this; }
}
class FakeNode {
  kind: string; out: FakeNode[] = []; ended = false; started = 0;
  gain = new Param(); frequency = new Param(); Q = new Param();
  threshold = new Param(); knee = new Param(); ratio = new Param(); attack = new Param(); release = new Param();
  type = ""; buffer: unknown = null; loop = false; onended: (() => void) | null = null;
  constructor(kind: string) { this.kind = kind; }
  connect(n: FakeNode) { this.out.push(n); return n; }
  disconnect() { this.out = []; }
  start() { this.started++; } stop() { /* noop */ }
  fireEnd() { this.ended = true; this.onended?.(); }
}
function fakeCtx(state: AudioContextState = "running") {
  const nodes: FakeNode[] = [];
  const mk = (k: string) => () => { const n = new FakeNode(k); nodes.push(n); return n; };
  const ctx = {
    state, currentTime: 0, sampleRate: 8000, destination: new FakeNode("destination"), nodes,
    createGain: mk("gain"), createDynamicsCompressor: mk("compressor"), createBiquadFilter: mk("filter"),
    createOscillator: mk("osc"), createBufferSource: mk("src"),
    createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
    listener: {},
    resume: vi.fn(async () => { ctx.state = "running"; }), suspend: vi.fn(async () => { ctx.state = "suspended"; }), close: vi.fn(async () => { ctx.state = "closed"; }),
    addEventListener: vi.fn(),
  };
  return ctx;
}
const asCtx = (c: ReturnType<typeof fakeCtx>) => c as unknown as BaseAudioContext;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("audio engine", () => {
  it("keeps the limiter chain intact: sfx/music -> master -> makeup -> limiter(ratio 20) -> ceiling -> destination", () => {
    const c = fakeCtx(); const e = createEngine(asCtx(c), false);
    const reach = (from: FakeNode, seen = new Set<FakeNode>()): Set<FakeNode> => { if (seen.has(from)) return seen; seen.add(from); from.out.forEach((n) => reach(n, seen)); return seen; };
    for (const bus of [e.sfx, e.music]) {
      const path = reach(bus as unknown as FakeNode);
      expect(path.has(e.master as unknown as FakeNode)).toBe(true);
      expect(path.has(c.destination)).toBe(true);
      const lim = [...path].find((n) => n.kind === "compressor");
      expect(lim?.ratio.value).toBe(20);
      expect(lim?.threshold.value).toBe(-10);
    }
    const comp = c.nodes.find((n) => n.kind === "compressor")!;
    const ceil = comp.out[0];
    expect(ceil.gain.value).toBeCloseTo(10 ** (CEILING_DB / 20), 6);
    expect(ceil.out).toEqual([c.destination]);
    expect(20 * Math.log10(ceil.gain.value)).toBeLessThanOrEqual(-3);
  });

  it("pooled voices: released on ended, capped at MAX_VOICES, never leaked", () => {
    const c = fakeCtx(); const e = createEngine(asCtx(c));
    const out = e.sfx;
    for (let i = 0; i < MAX_VOICES + 10; i++) toneHit(e, { dur: 0.1, f0: 400, peak: 0.2, out });
    const srcs = () => c.nodes.filter((n) => n.kind === "osc" && !n.ended);
    expect(srcs().length).toBe(MAX_VOICES); // extra one-shots dropped, not queued
    srcs().forEach((n) => n.fireEnd());
    toneHit(e, { dur: 0.1, f0: 400, peak: 0.2, out });
    noiseHit(e, { dur: 0.1, type: "lowpass", f0: 800, peak: 0.2, out });
    expect(srcs().length + c.nodes.filter((n) => n.kind === "src" && !n.ended).length).toBe(2);
    e.dispose();
  });

  it("a throw while building a voice releases it (no leak) and does not propagate", () => {
    const c = fakeCtx(); const e = createEngine(asCtx(c), false);
    const orig = c.createOscillator;
    c.createOscillator = () => { throw new Error("boom"); };
    for (let i = 0; i < MAX_VOICES * 2; i++) expect(() => toneHit(e, { dur: 0.1, f0: 400, peak: 0.2, out: e.sfx })).not.toThrow();
    c.createOscillator = orig;
    toneHit(e, { dur: 0.1, f0: 400, peak: 0.2, out: e.sfx });
    expect(c.nodes.filter((n) => n.kind === "osc").length).toBe(1); // pool still has room
  });

  it("a lost onended is recovered by the safety timer; a suspended live context drops sounds instead of queueing", () => {
    const c = fakeCtx(); const e = createEngine(asCtx(c));
    for (let i = 0; i < MAX_VOICES; i++) toneHit(e, { dur: 0.1, f0: 400, peak: 0.2, out: e.sfx });
    vi.advanceTimersByTime(3000); // no onended ever fires
    toneHit(e, { dur: 0.1, f0: 400, peak: 0.2, out: e.sfx });
    expect(c.nodes.filter((n) => n.kind === "osc").length).toBe(MAX_VOICES + 1);
    c.state = "suspended";
    const before = c.nodes.length;
    createSfx(e).tear(3, undefined);
    expect(c.nodes.length).toBe(before);
    e.dispose();
  });

  it("heartbeat rate and gain scale with proximity", () => {
    expect(heartbeatBpm(6)).toBe(72); expect(heartbeatBpm(0.5)).toBe(150); expect(heartbeatBpm(3)).toBeGreaterThan(heartbeatBpm(5));
    expect(heartbeatGain(3, 0)).toBe(0); expect(heartbeatGain(1, 2)).toBeGreaterThan(heartbeatGain(5, 1));
  });
});

describe("createAudio unlock", () => {
  function stubBrowser(resume: () => Promise<void>) {
    const c = fakeCtx("suspended");
    c.resume = vi.fn(async () => { await resume(); c.state = "running"; });
    const handlers: Record<string, ((e?: unknown) => void)[]> = {};
    const win = {
      AudioContext: function () { return c; },
      addEventListener: (t: string, f: () => void) => { (handlers[t] ??= []).push(f); },
      removeEventListener: (t: string, f: () => void) => { handlers[t] = (handlers[t] ?? []).filter((x) => x !== f); },
    };
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", { hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    return { c, handlers };
  }

  it("does not create a context before a gesture, and survives a rejected resume without unhandled rejections", async () => {
    const unhandled = vi.fn(); process.on("unhandledRejection", unhandled);
    const { c, handlers } = stubBrowser(async () => { throw new Error("NotAllowedError"); });
    const a = createAudio();
    expect(c.nodes.length).toBe(0);
    handlers.pointerdown[0]();
    expect(c.nodes.length).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(handlers.pointerdown?.length).toBe(1); // still armed: retried on the next gesture
    handlers.pointerdown[0](); // second gesture retries resume
    expect(c.resume).toHaveBeenCalledTimes(2);
    a.update({ t: 0, players: [], dropped: [], hud: { mode: "ffa", time: 0, timeLimit: null, aliveCount: 0, total: 0, stamina: 1, dodgeCd: 1, ripProgress: 0, threat: null, roleLine: "", floor: 1, digits: [], jailed: 0, catchersReleasedIn: 0, missions: [], cues: [], boost: false, interactProgress: 0, carryLine: "", cab: null, pa: null, role: "runner" }, items: [], cabs: [], spectating: null });
    a.onEvent({ type: "roundStart" });
    a.dispose();
    await vi.advanceTimersByTimeAsync(100);
    expect(c.close).toHaveBeenCalled();
    expect(unhandled).not.toHaveBeenCalled();
    process.off("unhandledRejection", unhandled);
  });

  it("disarms gesture listeners once running, and dispose is safe before any gesture", async () => {
    const { handlers } = stubBrowser(async () => {});
    const a = createAudio();
    handlers.keydown[0]();
    await vi.advanceTimersByTimeAsync(10);
    handlers.keydown[0]();
    expect(handlers.keydown.length).toBe(0);
    a.dispose();
    const b = createAudio(); b.dispose(); expect(() => b.unlock()).not.toThrow();
  });
});
