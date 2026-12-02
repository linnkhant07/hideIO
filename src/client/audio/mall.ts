import type { FxEvent } from "../api";
import type { Engine } from "./audioEngine";
import { midi, noiseHit, toneHit } from "./synth";

/** Procedural mall sounds: PA chime, alarm siren, elevator ding, mission/digit stingers. `myFloor` gates positional sounds. */
export function createMallSfx(e: Engine) {
  const now = () => e.ctx.currentTime;
  const seq = (notes: number[], step: number, type: OscillatorType, peak: number, dur = 0.35, at?: { x: number; z: number }) => {
    const out = e.dest(at), t0 = now();
    notes.forEach((n, i) => toneHit(e, { t: t0 + i * step, dur, type, f0: midi(n), peak, out }));
  };
  return {
    onEvent(ev: FxEvent, myFloor: number) {
      switch (ev.type) {
        case "pa": seq([76, 72, 67], 0.28, "triangle", 0.3, 0.6); noiseHit(e, { t: now() + 0.9, dur: 0.6, type: "bandpass", f0: 1500, q: 2, peak: 0.05, out: e.dest(undefined) }); break;
        case "alarm": {
          const out = e.dest(ev.floor === myFloor ? { x: ev.x, z: ev.z } : undefined), k = ev.floor === myFloor ? 1 : 0.4, t0 = now();
          for (let i = 0; i < 4; i++) toneHit(e, { t: t0 + i * 0.3, dur: 0.28, type: "sawtooth", f0: 620, f1: 920, peak: 0.16 * k, lp: 2400, out });
          break;
        }
        case "elevatorDing": if (Math.abs(ev.floor - myFloor) <= 1) seq([88], 0, "sine", ev.floor === myFloor ? 0.35 : 0.15, 0.9); break;
        case "missionOpen": seq([69, 73, 76], 0.1, "square", 0.12, 0.2); break;
        case "missionDone": seq([72, 76, 79, 84], 0.09, "triangle", 0.25, 0.3); break;
        case "digit": seq([76, 83, 88], 0.12, "sine", 0.35, 0.5); break;
        case "itemPickup": seq([79, 84], 0.07, "triangle", 0.2, 0.18); break;
        case "jailbreak": seq([67, 72, 76, 79, 84], 0.1, "square", 0.18, 0.3); break;
        default: break;
      }
    },
  };
}
