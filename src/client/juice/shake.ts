// Squared-trauma camera shake. Visual offset only: never touches the sim or input.
interface CamOffset { x: number; y: number; roll: number } // metres, metres, radians
export const SHAKE_DECAY = 1.6;                       // trauma per second
export const SHAKE_MAX_POS = 0.06;                    // metres
export const SHAKE_MAX_ROLL = (1.8 * Math.PI) / 180;  // radians

export interface Shake {
  add(amount: number): void;
  update(dt: number): void;
  offset(): CamOffset;
  readonly trauma: number;
  reset(): void;
}

// Smooth deterministic pseudo-noise in [-1,1]: three incommensurate sines per channel.
const noise = (t: number, ch: number) =>
  (Math.sin(t * 1.0 + ch * 12.9898) + 0.6 * Math.sin(t * 2.31 + ch * 78.233) + 0.35 * Math.sin(t * 4.77 + ch * 37.719)) / 1.95;

const SHAKE_FREQ = 22; // rad/s

export function createShake(isReduced: () => boolean = () => false): Shake {
  let trauma = 0;
  let time = 0;
  return {
    add(amount) { trauma = Math.min(1, trauma + Math.max(0, amount)); },
    update(dt) { time += dt; trauma = Math.max(0, trauma - SHAKE_DECAY * dt); },
    offset() {
      if (isReduced() || trauma <= 0) return { x: 0, y: 0, roll: 0 };
      const s = trauma * trauma, t = time * SHAKE_FREQ;
      return { x: s * SHAKE_MAX_POS * noise(t, 1), y: s * SHAKE_MAX_POS * noise(t, 2), roll: s * SHAKE_MAX_ROLL * noise(t, 3) };
    },
    get trauma() { return trauma; },
    reset() { trauma = 0; },
  };
}
