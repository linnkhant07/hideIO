import type { Engine } from "./audioEngine";

// Low-level one-shot building blocks. Every voice is pooled via engine.acquire/release.
export interface NoiseOpts {
  t?: number; dur: number; type: BiquadFilterType; f0: number; f1?: number; q?: number; peak: number;
  attack?: number; pitch?: number; pink?: boolean; crackle?: number; out: AudioNode;
}
export interface ToneOpts {
  t?: number; dur: number; type?: OscillatorType; f0: number; f1?: number; peak: number;
  attack?: number; pitch?: number; lp?: number; out: AudioNode;
}

/**
 * Claim one pooled voice. Returns an idempotent release function, or null when the pool is full / the context is not running.
 * The release is also armed on a wall-clock safety timer so a lost `onended` (closed or throttled context) can never leak a voice.
 */
export function claim(e: Engine, startsAt: number, dur: number): (() => void) | null {
  if (!e.acquire()) return null;
  let done = false;
  const release = () => { if (done) return; done = true; clearTimeout(timer); e.release(); };
  const lead = Math.max(0, startsAt - e.ctx.currentTime);
  const timer = setTimeout(release, (lead + dur + 2) * 1000);
  return release;
}

export const rp = () => 1 + (Math.random() * 2 - 1) * 0.06; // +-6% pitch variation

export function noiseHit(e: Engine, o: NoiseOpts): void {
  const t = o.t ?? e.ctx.currentTime, release = claim(e, t, o.dur);
  if (!release) return;
  try {
  const ctx = e.ctx, p = o.pitch ?? 1, atk = o.attack ?? 0.004;
  const src = e.noise(!!o.pink), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = o.type; f.Q.value = o.q ?? 0.8;
  f.frequency.setValueAtTime(o.f0 * p, t);
  if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1 * p), t + o.dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(o.peak, t + atk);
  if (o.crackle) { // paper-fibre texture: random amplitude steps through the decay
    const steps = Math.floor(o.dur / 0.014);
    for (let i = 1; i < steps; i++) {
      const k = 1 - i / steps;
      g.gain.setValueAtTime(o.peak * k * (0.3 + Math.random() * o.crackle), t + atk + i * 0.014);
    }
  }
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(f); f.connect(g); g.connect(o.out);
  src.onended = () => { release(); g.disconnect(); };
  src.start(t, Math.random() * 1.5); src.stop(t + o.dur + 0.02);
  } catch { release(); }
}

export function toneHit(e: Engine, o: ToneOpts): void {
  const t = o.t ?? e.ctx.currentTime, release = claim(e, t, o.dur);
  if (!release) return;
  try {
  const ctx = e.ctx, p = o.pitch ?? 1, atk = o.attack ?? 0.004;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.f0 * p, t);
  if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1 * p), t + o.dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(o.peak, t + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  let tail: AudioNode = osc;
  if (o.lp) { const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = o.lp; osc.connect(f); tail = f; }
  tail.connect(g); g.connect(o.out);
  osc.onended = () => { release(); g.disconnect(); };
  osc.start(t); osc.stop(t + o.dur + 0.02);
  } catch { release(); }
}

export const midi = (m: number) => 440 * 2 ** ((m - 69) / 12);
