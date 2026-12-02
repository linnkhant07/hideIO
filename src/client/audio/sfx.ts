import type { Engine } from "./audioEngine";
import { claim, midi, noiseHit, rp, toneHit } from "./synth";
import type { UiSoundKind } from "./uiSound";

type At = { x: number; z: number } | undefined;

// Everything here is procedurally synthesised (no downloaded clips).
export function createSfx(e: Engine) {
  const now = () => e.ctx.currentTime;
  return {
    footstep(at: At, strong: boolean, alt: boolean) {
      const out = e.dest(at), p = rp() * (alt ? 0.92 : 1.07), k = strong ? 1.35 : 1;
      noiseHit(e, { dur: 0.075, type: "lowpass", f0: 1100 * k, f1: 300, q: 0.7, peak: 0.34 * k, pitch: p, pink: true, out });
      toneHit(e, { dur: 0.09, f0: 120, f1: 52, peak: 0.3 * k, pitch: p, out });
    },
    ripStart(at: At) { // velcro grab rasp
      const out = e.dest(at);
      noiseHit(e, { dur: 0.14, type: "bandpass", f0: 3200, f1: 2200, q: 1.5, peak: 0.22, pitch: rp(), crackle: 0.9, out });
    },
    tear(stage: 1 | 2 | 3, at: At) { // paper tear: filtered noise burst + fibre crackle + velcro pop
      const out = e.dest(at), p = rp(), s = stage === 1 ? 0.45 : stage === 2 ? 0.7 : 1;
      const dur = 0.12 + 0.2 * s;
      noiseHit(e, { dur, type: "bandpass", f0: 5600, f1: 1300, q: 1.1, peak: 0.55 * s, attack: 0.006, pitch: p, crackle: 1.1, out });
      noiseHit(e, { dur: dur * 0.8, type: "highpass", f0: 2600, f1: 1800, q: 0.7, peak: 0.25 * s, pitch: p, crackle: 1.4, out });
      if (stage === 3) toneHit(e, { dur: 0.1, f0: 160, f1: 55, peak: 0.45, pitch: p, out });
    },
    yelp(seed: number, at: At, local = false) { // cartoon "aah!": saw through two formant filters
      const release = claim(e, now(), 0.5);
      if (!release) return;
      try {
      const ctx = e.ctx, t = now(), out = e.dest(at), v = 0.8 + ((seed >>> 0) % 100) / 100 * 0.55;
      const osc = ctx.createOscillator(), g = ctx.createGain(), f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), sum = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(330 * v, t);
      osc.frequency.exponentialRampToValueAtTime(760 * v, t + 0.11);
      osc.frequency.exponentialRampToValueAtTime(300 * v, t + 0.42);
      f1.type = "bandpass"; f1.frequency.value = 850; f1.Q.value = 4;
      f2.type = "bandpass"; f2.frequency.value = 1750; f2.Q.value = 6;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(local ? 0.5 : 0.4, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      osc.connect(f1); osc.connect(f2); f1.connect(sum); f2.connect(sum); sum.connect(g); g.connect(out);
      osc.onended = () => { release(); g.disconnect(); };
      osc.start(t); osc.stop(t + 0.5);
      } catch { release(); }
    },
    eliminated(local: boolean, at: At) {
      const out = e.dest(local ? undefined : at), t = now();
      if (!local) { toneHit(e, { dur: 0.28, f0: 520, f1: 180, peak: 0.2, out }); return; }
      [67, 66, 65, 64].forEach((m, i) => { // sad trombone
        const tt = t + i * 0.24 + 0.05;
        toneHit(e, { t: tt, dur: i === 3 ? 0.7 : 0.22, type: "sawtooth", f0: midi(m - 12), f1: midi(m - 12) * (i === 3 ? 0.9 : 0.99), peak: 0.22, attack: 0.02, lp: 1100, out });
      });
      noiseHit(e, { t, dur: 0.6, type: "highpass", f0: 6000, q: 0.5, peak: 0.12, out });
    },
    roundStart() { // ta-da bell arpeggio + shaker
      const out = e.dest(), t = now();
      [72, 76, 79, 84].forEach((m, i) => {
        toneHit(e, { t: t + i * 0.09, dur: 0.7, type: "triangle", f0: midi(m), peak: 0.26, out });
        toneHit(e, { t: t + i * 0.09, dur: 0.45, f0: midi(m + 12), peak: 0.1, out });
      });
      noiseHit(e, { t, dur: 0.35, type: "highpass", f0: 7000, q: 0.5, peak: 0.1, attack: 0.05, out });
    },
    roundEnd() { // brass chord stab + crash
      const out = e.dest(), t = now();
      [60, 64, 67, 72].forEach((m) => toneHit(e, { t, dur: 1.1, type: "sawtooth", f0: midi(m) * 0.98, f1: midi(m), peak: 0.13, attack: 0.04, lp: 2400, out }));
      [84, 88, 91].forEach((m, i) => toneHit(e, { t: t + 0.18 + i * 0.07, dur: 0.8, type: "triangle", f0: midi(m), peak: 0.12, out }));
      noiseHit(e, { t, dur: 1.2, type: "highpass", f0: 5200, q: 0.6, peak: 0.22, attack: 0.01, out });
    },
    dodge(at: At) { noiseHit(e, { dur: 0.17, type: "bandpass", f0: 500, f1: 2400, q: 1.2, peak: 0.24, attack: 0.05, pitch: rp(), pink: true, out: e.dest(at) }); },
    whiff(at: At) { noiseHit(e, { dur: 0.14, type: "bandpass", f0: 1800, f1: 600, q: 1, peak: 0.16, attack: 0.03, pitch: rp(), out: e.dest(at) }); },
    struggle(at: At) { noiseHit(e, { dur: 0.16, type: "bandpass", f0: 1200, f1: 900, q: 2, peak: 0.22, pitch: rp(), crackle: 1.2, out: e.dest(at) }); },
    ui(kind: UiSoundKind) {
      const out = e.dest(), t = now();
      switch (kind) {
        case "hover": toneHit(e, { dur: 0.035, type: "triangle", f0: 700, f1: 760, peak: 0.1, out }); break;
        case "click": toneHit(e, { dur: 0.06, f0: 880, f1: 1250, peak: 0.28, out }); noiseHit(e, { dur: 0.015, type: "highpass", f0: 4000, peak: 0.08, out }); break;
        case "confirm": toneHit(e, { dur: 0.1, f0: 784, peak: 0.26, out }); toneHit(e, { t: t + 0.07, dur: 0.22, f0: 1175, peak: 0.26, out }); break;
        case "back": toneHit(e, { dur: 0.09, f0: 740, f1: 520, peak: 0.24, out }); break;
        case "tick": toneHit(e, { dur: 0.16, f0: 660, peak: 0.34, out }); break;
        case "go": toneHit(e, { dur: 0.5, type: "triangle", f0: 1319, peak: 0.34, out }); toneHit(e, { dur: 0.5, f0: 1976, peak: 0.16, out }); break;
      }
    },
    /** Single heartbeat "lub-dub" scheduled at absolute time t. */
    beat(t: number, gain: number, bright: number) {
      const out = e.dest();
      toneHit(e, { t, dur: 0.16, f0: 78, f1: 42, peak: 0.7 * gain, attack: 0.008, out });
      toneHit(e, { t: t + 0.17, dur: 0.14, f0: 66, f1: 38, peak: 0.5 * gain, attack: 0.008, out });
      if (bright > 0) noiseHit(e, { t, dur: 0.05, type: "lowpass", f0: 700, q: 0.7, peak: 0.12 * gain * bright, out });
    },
  };
}
export type Sfx = ReturnType<typeof createSfx>;
