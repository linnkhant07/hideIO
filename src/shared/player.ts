import { T } from "./config";
import { pickOne, rand, randRange } from "./rng";
import type { Personality, Player, World } from "./types";

const PERSONALITIES: Personality[] = ["coward", "hunter", "traitor"];

export function makePlayer(world: World, n: { id: string; name: string; isBot: boolean }, x: number, z: number): Player {
  return {
    id: n.id, name: n.name, isBot: n.isBot, x, z, yaw: rand(world) * Math.PI * 2, vx: 0, vz: 0,
    alive: true, ripProgress: 0, ripTarget: null,
    team: 0, role: "none", lives: 1, tagType: "normal", tagOn: true, carry: null, protectedT: 0, speedMul: 1, suspect: null,
    stamina: 1, staminaDelay: 0, exhaustT: 0, dodgeT: 0, dodgeCd: 0, dodgeDx: 0, dodgeDz: -1, recoverT: 0,
    tearProgress: 0, tearStage: 0, struggleBonus: 0, struggleLock: 0, ripBuf: 0, dodgeBuf: 0, ripArmed: false,
    prevRip: false, prevDodge: false, prevStruggle: false, warnLevel: 0, warnT: 0,
    stats: { rips: 0, dodges: 0, struggles: 0, whiffs: 0, fleeT: 0, huntT: 0, mistakes: 0 },
    goalX: x, goalZ: z, thinkT: 0, skill: 0.75 + rand(world) * 0.7,
    personality: pickOne(world, PERSONALITIES), reactionT: randRange(world, T.botReactMin, T.botReactMax),
    threatSeenT: 0, preySeenT: 0, mistakeCd: rand(world) * 10, mistakeT: 0, mistakeKind: null, ripBeingT: 0, defendRoll: 0,
    stuckX: x, stuckZ: z, stuckT: 0, sideT: 0, sideDir: 1,
    floor: 1, conn: null, cab: null, item: null, interacting: false, interactProg: 0, boostToken: false, boostT: 0, connCd: 0,
    brain: { goalNode: -1, nextNode: -1, phase: 0, spot: "", t: 0, searched: 0, stallT: 0, stallX: x, stallZ: z, lastSeenNode: -1 },
    tap: false, holding: false, prevInteract: false, prevBoost: false,
  };
}
