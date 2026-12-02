import type { FxEvent } from "../api";

// Elimination reaction (1.2 s, 0.4x slow-mo, skippable by any key) and slow-mo on the last rip of a round.
export const REACTION_DURATION = 1.2;
export const REACTION_SCALE = 0.4;
const SKIP_GRACE = 0.2;   // ignore the key that is still held from the rip itself
const FINAL_WINDOW = 0.5; // roundEnd within this many raw seconds of a rip = "last rip"

export interface Reaction { active: boolean; progress: number; victim: string | null; x: number; z: number; final: boolean }

export interface Director {
  onEvent(e: FxEvent): void;
  update(rawDt: number): number; // sim dt scale from slow-mo
  skip(): void;
  reaction(): Reaction;
}

export function createDirector(localId = "me"): Director {
  let now = 0;
  let elapsed = 0;
  let active = false;
  let final = false;
  let victim: string | null = null;
  let vx = 0, vz = 0;
  let lastRip: { t: number; x: number; z: number; victim: string } | null = null;

  const start = (v: string | null, isFinal: boolean) => {
    if (active) { final = final || isFinal; return; }
    active = true; elapsed = 0; final = isFinal; victim = v;
    if (lastRip && (v === null || lastRip.victim === v)) { vx = lastRip.x; vz = lastRip.z; }
  };

  return {
    onEvent(e) {
      if (e.type === "ripSuccess") lastRip = { t: now, x: e.x, z: e.z, victim: e.victim };
      else if (e.type === "eliminated") {
        if (e.id === localId || e.by === localId) start(e.id, false);
      } else if (e.type === "roundEnd") {
        if (lastRip && now - lastRip.t <= FINAL_WINDOW) start(lastRip.victim, true);
      } else if (e.type === "roundStart") { active = false; lastRip = null; }
    },
    update(rawDt) {
      const dt = Math.min(rawDt, 0.1);
      now += dt;
      if (!active) return 1;
      elapsed += dt;
      if (elapsed >= REACTION_DURATION) { active = false; return 1; }
      const rampStart = REACTION_DURATION - 0.25;
      if (elapsed < rampStart) return REACTION_SCALE;
      const k = (elapsed - rampStart) / 0.25;
      return REACTION_SCALE + (1 - REACTION_SCALE) * k * k;
    },
    skip() { if (active && elapsed >= SKIP_GRACE) active = false; },
    reaction() { return { active, progress: active ? Math.min(1, elapsed / REACTION_DURATION) : 0, victim: active ? victim : null, x: vx, z: vz, final }; },
  };
}
