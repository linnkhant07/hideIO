import type { AudioApi, FxEvent, PlayerView, Snapshot } from "../api";
import { createEngine, type Engine } from "./audioEngine";
import { createHeartbeat } from "./heartbeat";
import { createMallSfx } from "./mall";
import { createMusic } from "./music";
import { createSfx } from "./sfx";
import { setUiSoundHandler } from "./uiSound";

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const STRIDE = 1.15; // metres per footstep

const GESTURES = ["pointerdown", "keydown", "touchstart"] as const;

export interface AudioExtras { dispose(): void }

/** Procedurally synthesised audio. Context is created on the first user gesture (A3); all promises are caught. */
export function createAudio(): AudioApi & AudioExtras {
  let engine: Engine | null = null;
  let actx: AudioContext | null = null;
  let sfx: ReturnType<typeof createSfx>;
  let music: ReturnType<typeof createMusic>;
  let beat: ReturnType<typeof createHeartbeat>;
  let mall: ReturnType<typeof createMallSfx>;
  let myFloor = 1;
  const players = new Map<string, PlayerView>();
  const stride = new Map<string, { d: number; alt: boolean }>();
  let me: PlayerView | null = null;
  let lastT = 0;
  let uiLast = 0;
  let disposed = false;

  const posOf = (id: string) => { const p = players.get(id); return p ? { x: p.x, z: p.z } : undefined; };
  const isMe = (id: string) => me?.id === id;

  const resume = () => {
    const c = actx;
    if (!c || c.state === "running" || c.state === "closed") return;
    try { void c.resume().catch(() => {}); } catch { /* never throw into gameplay */ }
  };
  const onVisibility = () => {
    const c = actx;
    if (!c || c.state === "closed") return;
    try { void (document.hidden ? c.suspend() : c.resume()).catch(() => {}); } catch { /* ignore */ }
  };

  // Gesture listeners stay armed until the context is actually running (a rejected or interrupted resume is retried on the next gesture).
  let armed = false;
  const onGesture = () => { unlock(); if (actx?.state === "running") disarm(); };
  const arm = () => { if (armed || disposed || typeof window === "undefined") return; armed = true; for (const ev of GESTURES) window.addEventListener(ev, onGesture, true); };
  const disarm = () => { if (!armed) return; armed = false; for (const ev of GESTURES) window.removeEventListener(ev, onGesture, true); };

  function unlock() {
    if (disposed) return;
    if (engine) { resume(); return; }
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctor({ latencyHint: "interactive" });
      actx = ctx;
      engine = createEngine(ctx);
      sfx = createSfx(engine); music = createMusic(engine); beat = createHeartbeat(engine, sfx); mall = createMallSfx(engine);
      music.start(); // idempotent; its scheduler idles until the context is running, so a rejected resume cannot strand it
      ctx.addEventListener?.("statechange", () => { if (ctx.state !== "running" && !disposed) arm(); });
      document.addEventListener("visibilitychange", onVisibility);
      resume();
    } catch { engine = null; actx = null; }
  }

  setUiSoundHandler((k) => {
    if (!engine) return;
    const t = performance.now();
    if (k === "hover" && t - uiLast < 60) return;
    uiLast = t;
    sfx.ui(k);
  });
  arm();

  return {
    unlock,
    dispose() {
      disposed = true; disarm();
      document.removeEventListener("visibilitychange", onVisibility);
      setUiSoundHandler(null);
      music?.stop(); engine?.dispose();
      try { void actx?.close().catch(() => {}); } catch { /* already closed */ }
      engine = null; actx = null;
    },
    onEvent(e: FxEvent) {
      if (!engine) return;
      switch (e.type) {
        case "ripStart": sfx.ripStart(posOf(e.attacker)); break;
        case "ripStaged": sfx.tear(e.stage, posOf(e.victim)); break;
        case "ripSuccess": { const at = { x: e.x, z: e.z }; sfx.tear(3, at); sfx.yelp(hash(e.victim), isMe(e.victim) ? undefined : at, isMe(e.victim)); break; }
        case "ripWhiff": sfx.whiff(posOf(e.attacker)); break;
        case "dodge": sfx.dodge(isMe(e.id) ? undefined : posOf(e.id)); break;
        case "struggle": sfx.struggle(isMe(e.victim) ? undefined : posOf(e.victim)); break;
        case "warn": beat.warn(e.level, e.dist); break;
        case "eliminated": sfx.eliminated(isMe(e.id), posOf(e.id)); break;
        case "roundStart": sfx.roundStart(); music.setMode("play"); break;
        case "roundEnd": beat.warn(0, 99); sfx.roundEnd(); music.setMode("menu"); break;
        default: mall.onEvent(e, myFloor); break;
      }
    },
    update(s: Snapshot) {
      players.clear();
      me = null;
      for (const p of s.players) { players.set(p.id, p); if (p.isMe) me = p; }
      if (!engine) return;
      myFloor = s.hud.floor;
      if (me) engine.setListener(me.x, me.z, me.yaw);
      beat.update(s.hud.threat ? s.hud.threat.dist : null);
      const dt = s.t - lastT; lastT = s.t;
      if (dt <= 0 || dt > 0.25) return;
      for (const p of s.players) { // footsteps from distance travelled
        let st = stride.get(p.id);
        if (!st) { st = { d: 0, alt: false }; stride.set(p.id, st); }
        if (!p.alive || p.speed < 0.6 || (p.anim !== "walk" && p.anim !== "run")) { st.d = Math.min(st.d, STRIDE * 0.5); continue; }
        st.d += p.speed * dt;
        if (st.d >= STRIDE) {
          st.d -= STRIDE; st.alt = !st.alt;
          if (!p.isMe && p.floor !== myFloor) continue;
          if (!p.isMe && me && Math.hypot(p.x - me.x, p.z - me.z) > 24) continue;
          sfx.footstep(p.isMe ? undefined : { x: p.x, z: p.z }, p.anim === "run", st.alt);
        }
      }
    },
  };
}
