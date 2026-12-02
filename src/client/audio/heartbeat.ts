import type { Engine } from "./audioEngine";
import type { Sfx } from "./sfx";

// Proximity heartbeat. Rate and gain follow the nearest hostile behind us: 6 m = calm 72 bpm, 0.5 m = frantic 150 bpm.
const HEARTBEAT_RANGE = 6;
const closeness = (dist: number) => 1 - Math.min(1, Math.max(0, (dist - 0.5) / (HEARTBEAT_RANGE - 0.5)));
export const heartbeatBpm = (dist: number) => 72 + (150 - 72) * closeness(dist);
export const heartbeatGain = (dist: number, level: 0 | 1 | 2) => (level === 0 ? 0 : 0.35 + 0.65 * closeness(dist));

export function createHeartbeat(e: Engine, sfx: Sfx) {
  let level: 0 | 1 | 2 = 0, dist = HEARTBEAT_RANGE, nextBeat = 0, lastThreatSeen = 0;
  return {
    warn(l: 0 | 1 | 2, d: number) {
      if (l > 0 && level === 0) nextBeat = e.ctx.currentTime + 0.02;
      level = l; dist = d; lastThreatSeen = e.ctx.currentTime;
    },
    /** Called each frame with the HUD threat distance (or null). Refines distance; stops if the threat vanished for >1 s without a level-0 warn. */
    update(threatDist: number | null) {
      const t = e.ctx.currentTime;
      if (level > 0) {
        if (threatDist !== null) { dist = threatDist; lastThreatSeen = t; }
        else if (t - lastThreatSeen > 1) level = 0;
      }
      if (level === 0 || e.ctx.state !== "running") return;
      if (nextBeat < t - 0.5) nextBeat = t;
      if (t >= nextBeat - 0.03) {
        sfx.beat(Math.max(nextBeat, t), heartbeatGain(dist, level), level === 2 ? 1 : 0);
        nextBeat = Math.max(nextBeat, t) + 60 / heartbeatBpm(dist);
      }
    },
    get level() { return level; },
  };
}
