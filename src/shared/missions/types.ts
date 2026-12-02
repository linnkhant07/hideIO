// Mission schema (docs/PRODUCT_M2.md 2.1).
import type { FloorId } from "../level/types";

export type MissionKind = "runningBall" | "selfieRoute" | "holdStation" | "delivery" | "triplePress" | "codeLock" | "jackpotSafe" | "jailbreak";
export type MissionStatus = "locked" | "open" | "active" | "done";
export type ItemKind = "ball" | "crate" | "jailKey";

export interface MissionReward { digits: number; boostToken: boolean; freeJailed: boolean }
export interface Intel { onOpen: boolean; onWork: boolean; alarmEverySec: number; alarmErrorM: number; exact: boolean }

export interface RunningBallParams { kind: "runningBall"; balls: number; needed: number; searchSec: number; searchR: number; rackSpot: string; hideSpots: string[]; looseResetSec: number; pulseR: number }
export interface SelfieParams { kind: "selfieRoute"; deskSpot: string; landmarkSpots: string[]; pick: number; windowSec: number; r: number; cooldownSec: number }
export interface HoldStationParams { kind: "holdStation"; spots: [string, string]; needSec: number; maxHolders: 1 | 2; decayPerSec: number; r: number }
export interface DeliveryParams { kind: "delivery"; pickSpot: string; dropSpot: string; windowSec: number; resetSec: number; walkMul: number }
export interface TriplePressParams { kind: "triplePress"; padSpots: string[]; holdSec: number; r: number; minRunners: number }
export interface CodeLockParams { kind: "codeLock"; spots: [string, string]; buttons: number; length: number; showSecPerSymbol: number; inputWindowSec: number; lockoutSec: number; r: number }
export interface JailbreakParams { kind: "jailbreak"; cabinetSpot: string; panelSpot: string; cabinetHoldSec: number; panelHoldSec: number; looseResetSec: number; earlyOpenJailed: number; earlyOpenAt: number }
export interface JackpotParams { kind: "jackpotSafe"; spots: [string, string]; needSec: number; soloSec: number; pairSec: number; decayPerSec: number; r: number }
export type MissionParams = RunningBallParams | SelfieParams | HoldStationParams | DeliveryParams | TriplePressParams | CodeLockParams | JackpotParams | JailbreakParams;

export interface MissionDef {
  id: string; kind: MissionKind; title: string; blurb: string; icon: string;
  opensAt: number; reward: MissionReward; intel: Intel; params: MissionParams;
}
export interface MissionState {
  id: string; status: MissionStatus; progress: number; // 0..1 for HUD
  holders: string[]; spotIdx: 0 | 1; hopped: boolean; campT: number;
  data: Record<string, number>;                       // kind-specific counters
}
export interface ItemState {
  id: string; kind: ItemKind; missionId: string; floor: FloorId; x: number; z: number;
  carrier: string | null; loose: boolean; looseT: number; homeSpot: string; colour: number;
}
export type { FloorId };
