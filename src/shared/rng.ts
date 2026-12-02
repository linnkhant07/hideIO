// Seeded RNG (mulberry32). The state lives in `world.rng` so a World is plain, comparable data.

export function rand(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const randRange = (s: { rng: number }, lo: number, hi: number) => lo + (hi - lo) * rand(s);
export const pickOne = <T>(s: { rng: number }, a: T[]): T => a[Math.floor(rand(s) * a.length)];

export function shuffle<T>(s: { rng: number }, a: T[]): T[] {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rand(s) * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
