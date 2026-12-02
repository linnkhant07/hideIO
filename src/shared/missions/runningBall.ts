// Running Ball: search hide spots (hold F), carry a visible ball, tap F at the rack. 4 of 6 = digit, extras = boost tokens.
import { rand, shuffle } from "../rng";
import type { Player, World } from "../types";
import type { ItemState, MissionDef, MissionState, RunningBallParams } from "./types";
import { atSpot, awardDigits, finishMission, giveBoost, itemOf, pickUp, spotOf, type MissionImpl } from "./util";

const P = (d: MissionDef) => d.params as RunningBallParams;
const hidden = (it: ItemState) => !it.carrier && !it.loose;

export const runningBall: MissionImpl = {
  init(w, def, m) {
    const pr = P(def), by: Record<number, string[]> = {};
    for (const id of shuffle(w, pr.hideSpots)) (by[spotOf(w, id).floor] ??= []).push(id);
    const floors = Object.keys(by), picks: string[] = [];
    for (let i = 0; picks.length < pr.balls && i < 99; i++) { const id = by[+floors[i % floors.length]].shift(); if (id) picks.push(id); }
    picks.forEach((id, i) => {
      const s = spotOf(w, id);
      w.mall!.items.push({ id: `${def.id}-ball${i}`, kind: "ball", missionId: def.id, floor: s.floor, x: s.x, z: s.z, carrier: null, loose: false, looseT: 0, homeSpot: id, colour: i });
    });
    m.data.delivered = 0; m.data.found = 0;
  },
  update(w, def, m, dt) {
    const pr = P(def), items = w.mall!.items.filter((i) => i.missionId === def.id), rack = spotOf(w, pr.rackSpot);
    let working = false;
    for (const p of w.players) {
      if (!p.alive || p.role !== "hider" || p.conn || p.cab) continue;
      const lock = `x:${p.id}`, tk = `s:${p.id}`, pk = `pk:${p.id}`;
      if (!p.holding) m.data[lock] = 0;
      if (p.item) {
        const it = itemOf(w, p.item);
        if (it && it.missionId === def.id && p.tap && atSpot(p, rack, rack.r)) {
          p.item = null; w.mall!.items.splice(w.mall!.items.indexOf(it), 1);
          m.data.delivered++;
          if (m.data.delivered === pr.needed) awardDigits(w, def.reward.digits);
          else if (m.data.delivered > pr.needed) giveBoost(p);
        }
        continue;
      }
      // loose ball: walk over for 0.3 s
      const loose = items.find((i) => i.loose && i.floor === p.floor && Math.hypot(i.x - p.x, i.z - p.z) < 1.0);
      if (loose) { m.data[pk] = (m.data[pk] ?? 0) + dt; if (m.data[pk] >= 0.3) { pickUp(w, p, loose); m.data[pk] = 0; } continue; }
      m.data[pk] = 0;
      // search a hide spot
      const near = pr.hideSpots.map((id) => spotOf(w, id)).find((s) => atSpot(p, s, pr.searchR));
      if (near && p.holding && !m.data[lock]) {
        m.data[tk] = (m.data[tk] ?? 0) + dt; p.interacting = true; p.interactProg = Math.min(1, m.data[tk] / pr.searchSec); working = true;
        if (m.data[tk] >= pr.searchSec) {
          m.data[tk] = 0; m.data[lock] = 1; p.interacting = false; p.interactProg = 0;
          const ball = items.find((i) => hidden(i) && i.homeSpot === near.id);
          if (ball) { pickUp(w, p, ball); m.data.found++; }
        }
      } else m.data[tk] = 0;
    }
    // loose balls reset to a random unused hide spot
    for (const it of items) {
      if (!it.loose) continue;
      it.looseT += dt;
      if (it.looseT >= pr.looseResetSec) {
        const free = pr.hideSpots.filter((id) => !items.some((o) => hidden(o) && o.homeSpot === id));
        const id = free.length ? free[Math.floor(rand(w) * free.length)] : it.homeSpot, s = spotOf(w, id);
        it.loose = false; it.looseT = 0; it.homeSpot = id; it.floor = s.floor; it.x = s.x; it.z = s.z;
      }
    }
    m.progress = Math.min(1, m.data.delivered / pr.needed);
    if (m.data.delivered >= pr.balls) finishMission(w, m);
    else if (working || m.data.found > 0) m.status = "active";
  },
  target(w, def, m) {
    const pr = P(def);
    const carrying = w.players.some((p) => p.item && itemOf(w, p.item)?.missionId === def.id);
    void m; void carrying;
    const s = spotOf(w, pr.rackSpot); return { floor: s.floor, x: s.x, z: s.z };
  },
};
export type { Player };
