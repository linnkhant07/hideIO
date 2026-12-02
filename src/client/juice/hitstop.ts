// Hitstop: returns a sim-dt scale (0 while frozen, else 1). Presentation-side only: the caller still samples input
// every frame and only multiplies the *sim* dt by the returned scale.
export const HITSTOP_SUCCESS_MS = 50;
export const HITSTOP_WHIFF_MS = 30;

export interface Hitstop {
  trigger(ms: number): void;
  update(rawDt: number): number;
  readonly active: boolean;
}

export function createHitstop(isEnabled: () => boolean = () => true): Hitstop {
  let remaining = 0;
  return {
    trigger(ms) { if (isEnabled()) remaining = Math.max(remaining, ms / 1000); },
    update(rawDt) {
      if (!isEnabled()) { remaining = 0; return 1; }
      if (remaining <= 0) return 1;
      remaining -= Math.min(rawDt, 0.1); // a stalled tab must not extend the freeze
      return 0;
    },
    get active() { return remaining > 0; },
  };
}
