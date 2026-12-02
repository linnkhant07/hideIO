import type { FxEvent, JuiceApi, RenderApi } from "../api";
import { getSettings } from "../ui/settings";
import { createConfetti } from "./confetti";
import { createDirector, type Reaction } from "./director";
import { createHitstop, HITSTOP_SUCCESS_MS, HITSTOP_WHIFF_MS } from "./hitstop";
import { createShake } from "./shake";

export interface JuiceExtras {
  /** Elimination-reaction state so the camera rig can orbit the victim while `active`. */
  reaction(): Reaction;
  skipReaction(): void;
  dispose(): void;
}

/** `localId` is the local player's PlayerView.id (default "me"). Only events involving the local player cause hitstop / full shake. */
export function createJuice(render: RenderApi, opts: { localId?: string } = {}): JuiceApi & JuiceExtras {
  const localId = opts.localId ?? "me";
  const hitstop = createHitstop(() => !getSettings().reduceShake);
  const shake = createShake(() => getSettings().reduceShake);
  const confetti = createConfetti(() => getSettings().reduceFlashes);
  const director = createDirector(localId);
  let lastRip = { x: 0, z: 0 };

  const ensureGroup = () => {
    const scene = render.scene as RenderApi["scene"] | undefined;
    if (scene && confetti.group.parent !== scene) scene.add(confetti.group);
  };

  const onKey = (e: KeyboardEvent) => { if (!e.repeat) director.skip(); };
  const onPointer = () => director.skip();
  if (typeof window !== "undefined") {
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
  }

  const involved = (...ids: (string | null)[]) => ids.includes(localId);

  return {
    onEvent(e: FxEvent) {
      director.onEvent(e);
      switch (e.type) {
        case "ripStart": if (involved(e.attacker, e.victim)) shake.add(0.06); break;
        case "ripStaged": if (involved(e.attacker, e.victim)) shake.add(0.12 * e.stage); break;
        case "ripSuccess": {
          lastRip = { x: e.x, z: e.z };
          const mine = involved(e.attacker, e.victim);
          if (mine) hitstop.trigger(HITSTOP_SUCCESS_MS);
          shake.add(mine ? 0.55 : 0.1);
          ensureGroup();
          confetti.burst(e.x, 1.3, e.z, mine ? 90 : 40, mine ? 1 : 0.7);
          break;
        }
        case "ripWhiff": if (e.attacker === localId) { hitstop.trigger(HITSTOP_WHIFF_MS); shake.add(0.15); } break;
        case "dodge": if (e.id === localId) shake.add(0.1); break;
        case "struggle": if (e.victim === localId) shake.add(0.2); break;
        case "eliminated": if (involved(e.id, e.by)) shake.add(0.35); break;
        case "roundEnd": ensureGroup(); confetti.burst(lastRip.x, 2.2, lastRip.z, 220, 1.3); break;
        case "roundStart": shake.reset(); break;
        default: break;
      }
    },
    update(rawDt) {
      ensureGroup();
      const dt = Math.min(Math.max(rawDt, 0), 0.1);
      shake.update(dt);
      const hit = hitstop.update(dt);
      const slow = director.update(dt);
      const scale = hit * slow;
      confetti.update(dt * scale);
      return scale;
    },
    cameraOffset() { return shake.offset(); },
    reaction: () => director.reaction(),
    skipReaction: () => director.skip(),
    dispose() {
      if (typeof window !== "undefined") { window.removeEventListener("keydown", onKey); window.removeEventListener("pointerdown", onPointer); }
      confetti.dispose();
    },
  };
}
