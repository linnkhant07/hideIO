// Hold Station: 1 holder +1/s, 2 holders +2/s (cap), decays when empty. Spot Hop to the backup after sustained catcher camping.
import type { HoldStationParams, MissionDef } from "./types";
import { atSpot, awardDigits, finishMission, spotOf, type MissionImpl } from "./util";
import { MALL } from "../config";

const P = (d: MissionDef) => d.params as HoldStationParams;

export const holdStation: MissionImpl = {
  init(_w, _def, m) { m.data.prog = 0; },
  update(w, def, m, dt) {
    const pr = P(def), s = spotOf(w, pr.spots[m.spotIdx]);
    const holders = w.players.filter((p) => atSpot(p, s, pr.r) && p.holding).slice(0, pr.maxHolders);
    m.holders = holders.map((p) => p.id);
    for (const p of holders) { p.interacting = true; p.interactProg = Math.min(1, m.data.prog / pr.needSec); }
    if (holders.length) { m.data.prog += holders.length * dt; m.status = "active"; }
    else m.data.prog = Math.max(0, m.data.prog - pr.decayPerSec * dt);
    if (!m.hopped && w.players.some((p) => p.alive && p.role === "chaser" && !p.conn && !p.cab && p.floor === s.floor && Math.hypot(p.x - s.x, p.z - s.z) < MALL.hopR)) m.campT += dt;
    if (!m.hopped && m.campT >= MALL.hopSec) { m.hopped = true; m.spotIdx = 1; w.mall!.fx.push({ type: "pa", text: "LOCATION CHANGED", floor: spotOf(w, pr.spots[1]).floor }); }
    m.progress = Math.min(1, m.data.prog / pr.needSec);
    if (m.data.prog >= pr.needSec) { awardDigits(w, def.reward.digits); finishMission(w, m); }
  },
  target(w, def, m) { const s = spotOf(w, P(def).spots[m.spotIdx]); return { floor: s.floor, x: s.x, z: s.z }; },
};
