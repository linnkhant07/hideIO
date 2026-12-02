// Keyboard + mouse (pointer lock) input. WASD move, mouse look, Q look-behind, E / LMB rip, F interact, 1-5 pick, B boost,
// Shift sprint (quick tap = dodge), Space dodge + struggle (+ spectate next when out).
import type { Input } from "../shared/types";

export interface HumanInput {
  sample(): Input;          // called once per fixed sim step; dodge/struggle latch until sampled
  readonly yaw: number;
  readonly pitch: number;
  readonly lookBack: boolean;
  readonly locked: boolean;
  readonly spaceCount: number; // increments on each Space press (spectate cycling)
  sensitivity: number;
  requestLock(): void;
  reset(): void;            // clear latches / held keys (new round, menu key presses must not leak in)
  onLockChange(cb: (locked: boolean) => void): void;
  dispose(): void;
}

const TAP_MS = 180;

export function createInput(canvas: HTMLCanvasElement): HumanInput {
  const keys = new Set<string>();
  let yaw = 0, pitch = 0, mouseDown = false, lookBack = false, locked = false, spaceCount = 0;
  let pickLatch: 0 | 1 | 2 | 3 | 4 | 5 = 0, boostLatch = false;
  let dodgeLatch = false, struggleLatch = false, shiftDownAt = 0, shiftUsed = false;
  let lockCb: (l: boolean) => void = () => {};
  const self = { sensitivity: 0.0022 };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Space" && locked) e.preventDefault(); // never block Space on menu buttons
    if (e.repeat || !locked) return;
    keys.add(e.code);
    if (e.code === "KeyQ") lookBack = true;
    if (e.code === "KeyB") boostLatch = true;
    if (e.code === "KeyE") spaceCount++; // spectate next when jailed (harmless otherwise)
    const dg = /^Digit([1-5])$/.exec(e.code); if (dg) pickLatch = +dg[1] as 1 | 2 | 3 | 4 | 5;
    if (e.code === "Space") { dodgeLatch = true; struggleLatch = true; spaceCount++; }
    if (e.code === "ShiftLeft" || e.code === "ShiftRight") { shiftDownAt = performance.now(); shiftUsed = false; }
    if (e.code === "KeyW" || e.code === "KeyA" || e.code === "KeyS" || e.code === "KeyD" || e.code === "KeyE") shiftUsed = true;
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
    if (e.code === "KeyQ") lookBack = false;
    if ((e.code === "ShiftLeft" || e.code === "ShiftRight") && performance.now() - shiftDownAt < TAP_MS && !shiftUsed) dodgeLatch = true;
  };
  const onMouseDown = (e: MouseEvent) => { if (e.button === 0 && locked) mouseDown = true; };
  const onMouseUp = (e: MouseEvent) => { if (e.button === 0) mouseDown = false; };
  const onMouseMove = (e: MouseEvent) => {
    if (!locked) return;
    yaw -= e.movementX * self.sensitivity;
    pitch = Math.max(-1.3, Math.min(1.3, pitch - e.movementY * self.sensitivity));
  };
  const onLock = () => {
    locked = document.pointerLockElement === canvas;
    if (!locked) { keys.clear(); mouseDown = false; lookBack = false; }
    lockCb(locked);
  };
  const onBlur = () => { keys.clear(); mouseDown = false; lookBack = false; };

  addEventListener("keydown", onKeyDown); addEventListener("keyup", onKeyUp);
  addEventListener("mousedown", onMouseDown); addEventListener("mouseup", onMouseUp); addEventListener("mousemove", onMouseMove);
  addEventListener("blur", onBlur);
  document.addEventListener("pointerlockchange", onLock);

  const k = (c: string) => (keys.has(c) ? 1 : 0);
  return {
    sample() {
      const out: Input = {
        moveX: k("KeyD") - k("KeyA"), moveZ: k("KeyW") - k("KeyS"), yaw,
        sprint: keys.has("ShiftLeft") || keys.has("ShiftRight"),
        rip: keys.has("KeyE") || mouseDown,
        dodge: dodgeLatch, struggle: struggleLatch,
        interact: keys.has("KeyF"), pick: pickLatch, boost: boostLatch,
      };
      dodgeLatch = false; struggleLatch = false; pickLatch = 0; boostLatch = false;
      return out;
    },
    get yaw() { return yaw; }, get pitch() { return pitch; }, get lookBack() { return lookBack; },
    get locked() { return locked; }, get spaceCount() { return spaceCount; },
    get sensitivity() { return self.sensitivity; }, set sensitivity(v: number) { self.sensitivity = v; },
    reset() { keys.clear(); mouseDown = false; lookBack = false; dodgeLatch = false; struggleLatch = false; pickLatch = 0; boostLatch = false; },
    requestLock() { try { const r = canvas.requestPointerLock() as unknown; if (r instanceof Promise) r.catch(() => { /* denied (e.g. Esc pressed during the request): user can click again */ }); } catch { /* denied: user can click again */ } },
    onLockChange(cb) { lockCb = cb; },
    dispose() {
      removeEventListener("keydown", onKeyDown); removeEventListener("keyup", onKeyUp);
      removeEventListener("mousedown", onMouseDown); removeEventListener("mouseup", onMouseUp); removeEventListener("mousemove", onMouseMove);
      removeEventListener("blur", onBlur); document.removeEventListener("pointerlockchange", onLock);
    },
  };
}
