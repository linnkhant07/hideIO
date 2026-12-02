// FROZEN CONTRACT (docs/PRODUCT.md section 4). Changes need PM approval.
import type { Mode, Role, TagType } from "../shared/types";

export type AnimState = "idle" | "walk" | "run" | "rip" | "struggle" | "dodge" | "stunned" | "out";

export interface PlayerView {            // render-only copy, produced each frame by session
  id: string; name: string; x: number; z: number; yaw: number; speed: number;
  anim: AnimState; alive: boolean; tagOn: boolean; tagTear: number; // 0..1 staged tear
  team: number; role: Role; tagType: TagType; isMe: boolean;
  ripTargetId: string | null; protectedT: number;
}
export interface HudView {
  mode: Mode; time: number; timeLimit: number | null; aliveCount: number; total: number;
  stamina: number;            // 0..1
  dodgeCd: number;            // 0..1 (1 = ready)
  ripProgress: number;        // 0..1
  threat: { dist: number; bearing: number } | null; // nearest hostile behind-ish; bearing rad, rel. to view
  roleLine: string;
}
export interface Snapshot { t: number; players: PlayerView[]; dropped: { owner: string; x: number; z: number }[]; hud: HudView; }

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
  | { type: "caption"; text: string; tone: "info" | "hype" | "betray" }; // show-style

export interface Modules {                 // each dev exports a factory returning one of these
  render: RenderApi; characters: CharacterApi; ui: UiApi; juice: JuiceApi; audio: AudioApi;
}
export interface RenderApi {
  init(canvas: HTMLCanvasElement): Promise<void>;
  scene: import("three").Scene;
  buildArena(mode: Mode): Promise<void>;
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
export interface UiApi { showMenu(): Promise<{ mode: Mode }>; update(s: Snapshot): void; caption(text: string, tone: string): void; showResult(winText: string, stats: Record<string, number>): Promise<"again" | "menu">; }
export interface JuiceApi { onEvent(e: FxEvent): void; update(rawDt: number): number /* simDt scale: 0 during hitstop, <1 slow-mo */; cameraOffset(): { x: number; y: number; roll: number }; }
export interface AudioApi { unlock(): void; onEvent(e: FxEvent): void; update(s: Snapshot): void; }
