// Tiny decoupling hook so ui/** can trigger interface sounds without importing the engine.
export type UiSoundKind = "click" | "hover" | "confirm" | "back" | "tick" | "go";
let handler: ((k: UiSoundKind) => void) | null = null;
export function setUiSoundHandler(h: ((k: UiSoundKind) => void) | null): void { handler = h; }
export function uiSound(k: UiSoundKind): void { try { handler?.(k); } catch { /* audio must never break UI */ } }
