// FROZEN CONTRACT (docs/PRODUCT.md section 4). Changes need PM approval.
import type { Mode, Role, TagType } from "../shared/types";
import type { MissionKind, MissionStatus, ItemKind } from "../shared/missions/types";
import type { LevelData, FloorId } from "../shared/level/types";

export type AnimState = "idle" | "walk" | "run" | "rip" | "struggle" | "dodge" | "stunned" | "out" | "interact" | "carry" | "ride";

export interface PlayerView {            // render-only copy, produced each frame by session
  id: string; name: string; x: number; z: number; yaw: number; speed: number;
  anim: AnimState; alive: boolean; tagOn: boolean; tagTear: number; // 0..1 staged tear
  team: number; role: Role; tagType: TagType; isMe: boolean;
  ripTargetId: string | null; protectedT: number;
  floor: FloorId; y: number;             // y = derived render height in metres
  carry: ItemKind | null; carryColour: number;
  onConnector: string | null; inCab: string | null;
  interacting: boolean;
}
export interface MissionHud { id: string; kind: MissionKind; title: string; blurb: string; icon: string; status: MissionStatus; progress: number; floor: FloorId | null; x: number | null; z: number | null; pinned: boolean }
export interface CueView { floor: FloorId; x: number; z: number; strength: number; kind: "step" | "rip" | "ding" | "siren" | "pulse" }
export interface HudView {
  mode: Mode; time: number; timeLimit: number | null; aliveCount: number; total: number;
  stamina: number;            // 0..1
  dodgeCd: number;            // 0..1 (1 = ready)
  ripProgress: number;        // 0..1
  threat: { dist: number; bearing: number } | null; // nearest hostile behind-ish; bearing rad, rel. to view
  roleLine: string;
  floor: FloorId; digits: (number | null)[]; jailed: number; catchersReleasedIn: number;
  missions: MissionHud[]; cues: CueView[]; boost: boolean; interactProgress: number; carryLine: string;
  cab: { id: string; floor: number; doors: "open" | "closed" | "moving"; occupants: number } | null;
  pa: string | null; role: "runner" | "catcher";
}
export interface Snapshot {
  t: number; players: PlayerView[]; dropped: { owner: string; x: number; z: number }[]; hud: HudView;
  items: { id: string; kind: ItemKind; floor: FloorId; x: number; z: number; loose: boolean; colour: number }[];
  cabs: { id: string; floorF: number; doors: "open" | "closed" | "moving" }[];
  spectating: string | null; // id of the player being spectated when ripped
}

export type FxEvent =
  | { type: "ripStart"; attacker: string; victim: string }
  | { type: "ripStaged"; attacker: string; victim: string; stage: 1 | 2 }
  | { type: "ripSuccess"; attacker: string; victim: string; x: number; z: number }
  | { type: "ripWhiff"; attacker: string }
  | { type: "dodge"; id: string }
  | { type: "struggle"; victim: string }
  | { type: "warn"; level: 0 | 1 | 2; dist: number; bearing: number } // only for the local player
  | { type: "eliminated"; id: string; by: string | null }
  | { type: "roundStart" } | { type: "roundEnd"; winText: string; winners: string[] }
  | { type: "caption"; text: string; tone: "info" | "hype" | "betray" } // show-style
  | { type: "missionOpen" | "missionDone"; id: string }
  | { type: "itemPickup" | "itemDrop"; item: string; by: string }
  | { type: "digit"; index: number }
  | { type: "alarm"; floor: FloorId; x: number; z: number }
  | { type: "elevatorDing"; id: string; floor: FloorId }
  | { type: "jailbreak" } | { type: "pa"; text: string; floor: FloorId | null };

export interface Modules {                 // each dev exports a factory returning one of these
  render: RenderApi; characters: CharacterApi; ui: UiApi; juice: JuiceApi; audio: AudioApi;
}
export interface RenderApi {
  init(canvas: HTMLCanvasElement): Promise<void>;
  scene: import("three").Scene;
  buildArena(mode: Mode): Promise<void>;
  buildLevel(level: LevelData): Promise<void>;       // replaces buildArena for mode "mall"
  setVisibleFloors(floors: FloorId[]): void;         // session computes from player floor/connector/atrium
  setCamera(p: { x: number; y: number; z: number; yaw: number; pitch: number; lookBack: boolean; offset: { x: number; y: number; roll: number } }): void;
  render(dt: number): void;
  setQuality(q: "low" | "med" | "high"): void;
  resize(): void;
}
export interface CharacterApi {
  sync(players: PlayerView[], dt: number): void;      // creates/updates/removes; sets scene content under render.scene
  playOneShot(id: string, anim: AnimState): void;
  setHidden(id: string, hidden: boolean): void;       // hide local body in first person
  spawnDroppedTag(owner: string, x: number, z: number): void;
}
export interface UiApi { showMenu(): Promise<{ mode: Mode; role: "runner" | "catcher" }>; update(s: Snapshot): void; caption(text: string, tone: string): void; showResult(winText: string, stats: Record<string, number>): Promise<"again" | "menu">; }
export interface JuiceApi { onEvent(e: FxEvent): void; update(rawDt: number): number /* simDt scale: 0 during hitstop, <1 slow-mo */; cameraOffset(): { x: number; y: number; roll: number }; }
export interface AudioApi { unlock(): void; onEvent(e: FxEvent): void; update(s: Snapshot): void; }
