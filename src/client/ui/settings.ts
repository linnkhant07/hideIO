// Persistent player settings (localStorage, always try/catch). Shared by ui, audio, juice and (via subscribeSettings) Gameplay/Render.
export type Quality = "low" | "med" | "high";
export interface Settings {
  quality: Quality;
  master: number; sfx: number; music: number; // 0..1
  sensitivity: number;                        // mouse sensitivity multiplier 0.3..2.5
  reduceShake: boolean;                       // zeroes camera trauma offset and hitstop
  reduceFlashes: boolean;                     // no flashes, no pulsing, fewer confetti
  bigWarning: boolean;                        // larger, labelled back-warning arrow
}

export const DEFAULT_SETTINGS: Settings = {
  quality: "high", master: 0.8, sfx: 1, music: 0.6, sensitivity: 1,
  reduceShake: false, reduceFlashes: false, bigWarning: false,
};

const KEY = "hideio.settings.v1";
const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);

export function sanitizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  return {
    quality: r.quality === "low" || r.quality === "med" || r.quality === "high" ? r.quality : d.quality,
    master: clamp(r.master, 0, 1, d.master), sfx: clamp(r.sfx, 0, 1, d.sfx), music: clamp(r.music, 0, 1, d.music),
    sensitivity: clamp(r.sensitivity, 0.3, 2.5, d.sensitivity),
    reduceShake: bool(r.reduceShake, d.reduceShake), reduceFlashes: bool(r.reduceFlashes, d.reduceFlashes), bigWarning: bool(r.bigWarning, d.bigWarning),
  };
}

function load(): Settings {
  try {
    const s = localStorage.getItem(KEY);
    return sanitizeSettings(s ? JSON.parse(s) : null);
  } catch { return { ...DEFAULT_SETTINGS }; }
}

let current: Settings = load();
const listeners = new Set<(s: Settings) => void>();

export const getSettings = (): Settings => current;

export function updateSettings(patch: Partial<Settings>): Settings {
  current = sanitizeSettings({ ...current, ...patch });
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* storage unavailable: keep in memory */ }
  for (const fn of listeners) fn(current);
  return current;
}

/** Subscribe to changes. Calls `fn` once immediately so consumers can apply the persisted values. Returns unsubscribe. */
export function subscribeSettings(fn: (s: Settings) => void): () => void {
  listeners.add(fn);
  fn(current);
  return () => { listeners.delete(fn); };
}
