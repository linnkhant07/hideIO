import type { Engine } from "./audioEngine";
import { midi, noiseHit, toneHit } from "./synth";

// Procedural upbeat bed: 116 BPM, C - G - Am - F, 4-on-the-floor + offbeat bass + plucky arp + pad.
// A lookahead scheduler (setInterval) queues notes ahead of the audio clock.
const BPM = 116, STEP = 60 / BPM / 4;
const CHORDS = [[60, 64, 67], [59, 62, 67], [57, 60, 64], [57, 60, 65]];
const BASS = [36, 43, 45, 41];
export type MusicMode = "menu" | "play";

export function createMusic(e: Engine) {
  let timer: ReturnType<typeof setInterval> | null = null;
  let step = 0, nextT = 0, mode: MusicMode = "menu", nextChime = 0;
  const ambGain = e.ctx.createGain();
  ambGain.gain.value = 0;
  let ambStarted = false;

  const startAmbient = () => { // mall murmur bed: two band-limited pink noise layers with slow LFO swell
    if (ambStarted) return; ambStarted = true;
    const ctx = e.ctx;
    ambGain.connect(e.sfx);
    for (const [f, q, g, lfoHz] of [[420, 0.5, 1, 0.11], [1700, 1.8, 0.35, 0.31]] as const) {
      const src = e.noise(true), bp = ctx.createBiquadFilter(), gn = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
      bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = q; gn.gain.value = g * 0.7;
      lfo.frequency.value = lfoHz; depth.gain.value = g * 0.3;
      lfo.connect(depth); depth.connect(gn.gain);
      src.connect(bp); bp.connect(gn); gn.connect(ambGain);
      src.start(0, Math.random()); lfo.start();
    }
  };

  const drums = (s: number, t: number, lv: number) => {
    const out = e.music;
    if (s % 4 === 0) toneHit(e, { t, dur: 0.18, f0: 150, f1: 42, peak: 0.55 * lv, attack: 0.002, out });
    if (s === 4 || s === 12) {
      noiseHit(e, { t, dur: 0.16, type: "bandpass", f0: 1900, q: 0.8, peak: 0.28 * lv, attack: 0.002, out });
      toneHit(e, { t, dur: 0.1, type: "triangle", f0: 220, f1: 140, peak: 0.16 * lv, out });
    }
    if (s % 2 === 0) noiseHit(e, { t, dur: s % 4 === 2 ? 0.1 : 0.04, type: "highpass", f0: 7500, q: 0.5, peak: (s % 4 === 2 ? 0.11 : 0.07) * lv, attack: 0.001, out });
  };

  const schedule = (i: number, t: number) => {
    const bar = (i >> 4) & 3, s = i & 15, lv = mode === "menu" ? 1 : 0.7, out = e.music;
    drums(s, t, lv);
    if (s === 0 || s === 3 || s === 6 || s === 10 || s === 14) {
      const f = midi(BASS[bar] + (s === 14 ? 12 : 0));
      toneHit(e, { t, dur: 0.22, type: "sawtooth", f0: f, peak: 0.2 * lv, attack: 0.005, lp: 520, out });
    }
    if (mode === "menu" && s % 2 === 0) { // arp
      const c = CHORDS[bar], idx = [0, 1, 2, 1, 2, 1, 0, 2][(s / 2) | 0];
      toneHit(e, { t, dur: 0.2, type: "triangle", f0: midi(c[idx] + 24), peak: 0.1, attack: 0.002, lp: 3200, out });
    }
    if (s === 0) for (const n of CHORDS[bar]) toneHit(e, { t, dur: STEP * 15, type: "sine", f0: midi(n + 12), peak: mode === "menu" ? 0.05 : 0.035, attack: 0.25, out });
  };

  const tick = () => {
    const ctx = e.ctx;
    if (ctx.state !== "running") { nextT = ctx.currentTime + 0.05; return; }
    if (nextT < ctx.currentTime - 0.3) nextT = ctx.currentTime + 0.05; // tab was throttled: skip the backlog
    while (nextT < ctx.currentTime + 0.15) { schedule(step, nextT); step = (step + 1) % 64; nextT += STEP; }
    if (mode === "play" && ctx.currentTime > nextChime) { // PA chime every 25-45 s
      if (nextChime > 0) { toneHit(e, { dur: 1.2, f0: midi(88), peak: 0.07, out: e.sfx }); toneHit(e, { t: ctx.currentTime + 0.4, dur: 1.5, f0: midi(84), peak: 0.07, out: e.sfx }); }
      nextChime = ctx.currentTime + 25 + Math.random() * 20;
    }
  };

  return {
    start() { if (timer) return; startAmbient(); nextT = e.ctx.currentTime + 0.1; timer = setInterval(tick, 30); },
    /** Schedule `steps` 16th-notes starting at absolute time t0 (used by the offline peak-level test). */
    preview(t0: number, steps: number) { for (let i = 0; i < steps; i++) schedule(i % 64, t0 + i * STEP); },
    stop() { if (timer) clearInterval(timer); timer = null; },
    setMode(m: MusicMode) {
      mode = m;
      const t = e.ctx.currentTime;
      ambGain.gain.setTargetAtTime(m === "play" ? 0.1 : 0.025, t, 0.6);
    },
  };
}
