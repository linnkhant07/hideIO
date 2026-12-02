// Level data schema (docs/PRODUCT_M2.md 4.5). geometry = sim (Dev 1), dressing = renderer (Dev 2).
export type FloorId = 0 | 1 | 2 | 3 | 4;           // 0 = B1, 4 = rooftop
export const FLOOR_H = 5;
export const floorY = (f: number) => (f - 1) * FLOOR_H;
export interface Rect { x: number; z: number; w: number; d: number }  // centre-based

export type SolidKind = "wall" | "shopfront" | "glass" | "balustrade" | "pillar" | "shelf" | "counter";
export interface Solid extends Rect { id: string; floor: FloorId; h: number; kind: SolidKind; blocksLOS: boolean }

export type GateKind = "catcherPen" | "exit" | "elevatorDoor";
export interface Gate { id: string; floor: FloorId; rect: Rect; h: number; kind: GateKind; connectorId?: string }

export interface Landing { floor: FloorId; x: number; z: number; yaw: number }
export interface StairDef { kind: "stairs"; id: string; a: Landing; b: Landing; length: number; width: number; staffOnly?: boolean }
export interface EscalatorDef { kind: "escalator"; id: string; pair: string; from: Landing; to: Landing; length: number; belt: number }
export interface ElevatorDef {
  kind: "elevator"; id: string; bank: string; shaft: Rect; doorSide: "N" | "S" | "E" | "W";
  floors: FloorId[]; capacity: number; secPerFloor: number; openSec: number; dwellSec: number; closeSec: number;
}
export type Connector = StairDef | EscalatorDef | ElevatorDef;

export interface VoidDef { id: string; floors: FloorId[]; rect: Rect; sightZone: Rect }  // floor absent on these floors; rails are Solids

export type ZoneKind = "concourse" | "shop" | "foodCourt" | "supermarket" | "cinema" | "kids" | "restroom" | "boh" | "garden" | "jail" | "lounge" | "lobby" | "plaza";
export interface Zone { id: string; name: string; floor: FloorId; rect: Rect; kind: ZoneKind }  // names feed PA hints

export type SpotKind = "ballHide" | "ballRack" | "station" | "cratePick" | "crateDrop" | "pad" | "codeConsole" | "safe" | "keyCabinet" | "selfie" | "exitConsole" | "jailRescue" | "infoDesk";
export interface Spot { id: string; kind: SpotKind; floor: FloorId; x: number; z: number; r: number; zoneId: string }

export interface Spawn { floor: FloorId; x: number; z: number; yaw: number }
export interface NavNode { id: number; floor: FloorId; x: number; z: number; zoneId?: string }  // edges auto-built from connectors + same-floor LOS

export interface LevelGeometry {
  id: string; version: number; activeFloors: FloorId[]; bounds: Rect;
  solids: Solid[]; gates: Gate[]; voids: VoidDef[]; connectors: Connector[]; zones: Zone[];
  spots: Spot[]; nav: NavNode[];
  spawns: { runner: Spawn[]; catcher: Spawn[] }; jail: { floor: FloorId; room: Rect; door: Rect; rescue: Spot; slots: Spawn[] };
}

// ---- renderer-only (mall.dressing.ts) ----
export type ShopArchetype = "fashion" | "beauty" | "electronics" | "cafe" | "restaurant" | "supermarket" | "books" | "toys" | "sports" | "jewellery" | "arcade" | "cinemaLobby" | "gym" | "kids" | "service" | "generic";
export interface SignDef { text: string; lang: "ko" | "en"; style: "neon" | "backlit" | "painted"; colour: number; w: number; h: number }
export interface PropPlacement { asset: string; x: number; z: number; y?: number; yaw: number; scale?: number; instanced?: boolean }
export interface ShopDress { shopId: string; zoneId: string; archetype: ShopArchetype; frontage: { x: number; z: number; yaw: number; w: number }; sign: SignDef; interiorLazy: boolean; props: PropPlacement[] }
export interface LightZone { zoneId: string; ambient: number; tint: number; ceilingPanels: { x: number; z: number; w: number; d: number; intensity: number }[]; realtime: number }  // realtime = max real lights
export interface MaterialSlots { floor: string; wall: string; ceiling: string; trim: string }  // ambientCG ids
export interface LevelDressing { shops: ShopDress[]; lights: LightZone[]; materialsByZone: Record<string, MaterialSlots>; hdri: string }
export interface LevelData extends LevelGeometry { dressing: LevelDressing }
