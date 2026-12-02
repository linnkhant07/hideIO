// Shared simulation types. DOM-free, three-free.
import type { FloorId } from "./level/types";
import type { MallState } from "./mallTypes";

export type Mode = "ffa" | "oneSided" | "oneVsAll" | "teams" | "zombie" | "spy" | "specials" | "mall";
export type Role = "none" | "chaser" | "hider" | "human" | "zombie" | "parent" | "spy" | "innocent";
export type TagType = "normal" | "double" | "trap";
export type Personality = "coward" | "hunter" | "traitor";

export interface Box { x: number; z: number; w: number; d: number; h: number } // center-based, XZ footprint

interface PlayerStats {
  rips: number; dodges: number; struggles: number; whiffs: number;
  fleeT: number; huntT: number; mistakes: number;
}

export interface Player {
  id: string; name: string; isBot: boolean;
  x: number; z: number; yaw: number; vx: number; vz: number;
  alive: boolean; ripProgress: number; ripTarget: string | null;
  team: number; role: Role; lives: number; tagType: TagType; tagOn: boolean;
  carry: string | null; protectedT: number; speedMul: number; suspect: string | null;
  // movement / combat state
  stamina: number; staminaDelay: number; exhaustT: number;
  dodgeT: number; dodgeCd: number; dodgeDx: number; dodgeDz: number; recoverT: number;
  tearProgress: number; // 0..1, how torn this player's tag currently is (victim side)
  tearStage: 0 | 1 | 2; struggleBonus: number; struggleLock: number;
  ripBuf: number; dodgeBuf: number; ripArmed: boolean;
  prevRip: boolean; prevDodge: boolean; prevStruggle: boolean;
  warnLevel: 0 | 1 | 2; warnT: number;
  stats: PlayerStats;
  // bot brain
  goalX: number; goalZ: number; thinkT: number; skill: number;
  personality: Personality; reactionT: number; threatSeenT: number; preySeenT: number;
  mistakeCd: number; mistakeT: number; mistakeKind: "lose" | "wrong" | "badrip" | null;
  ripBeingT: number; defendRoll: number;
  stuckX: number; stuckZ: number; stuckT: number; sideT: number; sideDir: number;
  // mall (M2): per-floor position. conn/cab set while on a connector / in an elevator. Legacy modes leave floor = 1.
  floor: FloorId; conn: { id: string; s: number; dir: 1 | -1 } | null; cab: string | null;
  item: string | null;            // carried ItemState id
  interacting: boolean; interactProg: number; // 0..1 progress ring
  boostToken: boolean; boostT: number; connCd: number; brain: Brain;
  tap: boolean; holding: boolean; prevInteract: boolean; prevBoost: boolean; // interact edge / level (sim-computed)
}

/** Mall bot memory (plain data). */
export interface Brain { goalNode: number; nextNode: number; phase: number; spot: string; t: number; searched: number; stallT: number; stallX: number; stallZ: number; lastSeenNode: number }

/** moveZ>0 = forward. dodge/struggle are level signals; the sim edge-detects them. */
export interface Input { moveX: number; moveZ: number; yaw: number; sprint: boolean; rip: boolean; dodge: boolean; struggle: boolean; interact?: boolean; pick?: 0 | 1 | 2 | 3 | 4 | 5; boost?: boolean }

interface Dropped { owner: string; x: number; z: number }

type GameEventType =
  | "rip" | "damage" | "trap" | "friendly" | "convert" | "pickup" | "revive"
  | "ripStart" | "ripStaged" | "ripWhiff" | "dodge" | "struggle" | "warn";
export interface GameEvent {
  type: GameEventType; attacker: string; victim: string;
  floor?: number; stage?: 1 | 2; level?: 0 | 1 | 2; dist?: number; bearing?: number; x?: number; z?: number;
}

export interface World {
  mode: Mode; timeLimit: number | null; revive: boolean; rng: number;
  map: Box[]; bounds: { w: number; d: number }; jail: [number, number];
  players: Player[]; time: number; dropped: Dropped[];
  over: boolean; winText: string; winners: string[]; events: GameEvent[];
  mall?: MallState;
}
