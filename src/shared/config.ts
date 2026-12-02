import type { Mode } from "./types";

export const T = {
  radius: 0.4,
  walkSpeed: 4.2,
  sprintSpeed: 6.4,
  ripRange: 1.4, // ASSUMED
  ripBackCone: (60 * Math.PI) / 180, // attacker must be within this angle of target's back
  ripFacing: (40 * Math.PI) / 180, // attacker must face target
  ripTime: 0.35, // ASSUMED: short grab so a turn-around can save you
  botSightRange: 14,
  botFleeRange: 5,
  reviveProtect: 3,
  // movement feel (M1)
  accelT: 0.1, decelT: 0.06, inputBuffer: 0.1,
  // dodge (M3)
  dodgeTime: 0.2, dodgeCd: 1.2, dodgeSpeed: 9, recoverT: 0.25, recoverSpeedMul: 0.35,
  // stamina (M4)
  sprintTime: 3, staminaRegenTime: 2, staminaDelay: 0.7, exhaustT: 1,
  // back-warning
  warnRange1: 6, warnRange2: 3, warnArc: (80 * Math.PI) / 180, warnInterval: 0.15,
  // staged tear + struggle
  tearStage1: 0.33, tearStage2: 0.66, struggleBack: 0.12, struggleLock: 0.15, struggleCap: 0.25,
  // bots (M5)
  botReactMin: 0.15, botReactMax: 0.4, mistakeSpacing: 20, mistakeRate: 1 / 12,
};

export const MODE_ORDER: Mode[] = ["ffa", "oneSided", "oneVsAll", "teams", "zombie", "spy", "specials"];
export const MODES: Record<Mode, { name: string; ref: string; blurb: string; timeLimit: number | null }> = {
  ffa: { name: "Free-for-all", ref: "Ep 42 / 175 / 195", blurb: "Everyone for themselves. Last tag standing wins (6 min limit).", timeLimit: 360 },
  oneSided: { name: "One-sided chasers", ref: "일방룰", blurb: "3 chasers can't be ripped. You're a hider: survive until time runs out.", timeLimit: 150 },
  oneVsAll: { name: "1 vs All", ref: "Ep 19", blurb: "You are the lone chaser. Rip all 9 hiders before time runs out.", timeLimit: 300 },
  teams: { name: "Team battle + revive", ref: "Ep 84 team-kill", blurb: "Red vs Blue. Ripping a teammate knocks YOU out. Carry a teammate's torn tag to the jail to revive them.", timeLimit: 240 },
  zombie: { name: "Zombie parent", ref: "Ep 98", blurb: "Zombies convert humans by ripping tags. Humans win only by ripping the parent zombie's tag.", timeLimit: 180 },
  spy: { name: "Spy", ref: "Ep 60 / 140 / 265", blurb: "One hidden spy. Spy wins by being last with a tag; everyone else must rip the spy.", timeLimit: 300 },
  mall: { name: "Mall Mission", ref: "Running Man mall", blurb: "3 catchers vs 7 runners. Collect the code, open the exit.", timeLimit: 480 },
  specials: { name: "Special tags", ref: "Baidu wiki / 2016 strategy race", blurb: "Free-for-all, but some tags are secretly DOUBLE (2 rips) or TRAPS (ripper is out).", timeLimit: 360 },
};

/** Mall Mission tuning (docs/PRODUCT_M2.md 1.2). All ASSUMED. */
export const MALL = {
  roundTime: 480, releaseAt: 25, catchers: 3, runnerSpeed: 1.06, catcherSpeed: 1.0, catchWinAlive: 2, surviveTagged: 3, digitsMax: 5,
  exitHoldSec: 8, exitDecay: 2, exitR: 1.5,
  stairWalk: 0.85, stairSprint: 0.8, connR: 1.0, connDot: 0.3, protectAfterConn: 0.5,
  ballSpeed: 0.95, ballDrain: 1.3, crateSpeed: 0.92,
  boostSec: 6, boostMul: 1.12, hopSec: 25, hopR: 10, jailNoRipR: 6, freedProtect: 3,
  walkLoud: 6, sprintLoud: 12, ripLoud: 14, dingLoud: 20, senseR: 16,
};
