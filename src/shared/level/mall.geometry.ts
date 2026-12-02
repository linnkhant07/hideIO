// Mall sim geometry, slice: L1-L3 (96x64 m floors). Procedurally authored from the block plan in docs/PRODUCT_M2.md 4.
// Layout: hall x[-36,36] z[-18,18]; rim rooms N/S (x[-24,24]), W/E (z[-18,18]); four corner lobbies; atrium void on L2/L3.
// Every room has two doors onto the hall (jail: one). Door gaps sit on multiples of 3 m so the 3 m nav grid hits them.
import type { Connector, FloorId, Gate, LevelGeometry, NavNode, Rect, Solid, SolidKind, Spawn, Spot, SpotKind, Zone, ZoneKind } from "./types";

const FLOORS: FloorId[] = [1, 2, 3];
const TH = 0.4;
const solids: Solid[] = [], gates: Gate[] = [], zones: Zone[] = [], spots: Spot[] = [];
const rooms: { id: string; floor: FloorId; cx: number; cz: number }[] = [];
let sid = 0;

function seg(floor: FloorId, x0: number, z0: number, x1: number, z1: number, kind: SolidKind, blocksLOS = true, h = 4, th = TH) {
  const horiz = z0 === z1;
  const len = horiz ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  if (len < 0.01) return;
  solids.push({ id: `s${sid++}`, floor, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: horiz ? len : th, d: horiz ? th : len, h, kind, blocksLOS });
}
/** Wall along one side with door gaps (2 gaps of 2.4 m at L/4 and 3L/4, or 1 gap of 3 m at L/2). */
function side(floor: FloorId, a0: number, a1: number, fixed: number, horiz: boolean, doors: 0 | 1 | 2, kind: SolidKind) {
  const L = a1 - a0;
  const gaps: [number, number][] = doors === 2 ? [[L / 4 - 1.2, L / 4 + 1.2], [3 * L / 4 - 1.2, 3 * L / 4 + 1.2]] : doors === 1 ? [[L / 2 - 1.5, L / 2 + 1.5]] : [];
  let cur = a0;
  const put = (s: number, e: number, k: SolidKind) => horiz ? seg(floor, s, fixed, e, fixed, k) : seg(floor, fixed, s, fixed, e, k);
  for (const [g0, g1] of gaps) { put(cur, a0 + g0, kind); cur = a0 + g1; }
  put(cur, a1, kind);
}
const OUT = (v: number) => Math.abs(v) === 48 || Math.abs(v) === 32;
function room(floor: FloorId, id: string, name: string, x0: number, x1: number, z0: number, z1: number, door: "N" | "S" | "E" | "W", doors: 1 | 2, kind: ZoneKind = "shop") {
  const sides: Record<string, [number, number, number, boolean]> = { N: [x0, x1, z0, true], S: [x0, x1, z1, true], W: [z0, z1, x0, false], E: [z0, z1, x1, false] };
  for (const k of ["N", "S", "W", "E"]) {
    const [a0, a1, fixed, horiz] = sides[k];
    if (OUT(fixed)) continue;
    side(floor, a0, a1, fixed, horiz, k === door ? doors : 0, k === door ? "shopfront" : "wall");
  }
  zones.push({ id, name, floor, rect: { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 }, kind });
  rooms.push({ id, floor, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 });
}
const zone = (floor: FloorId, id: string, name: string, x0: number, x1: number, z0: number, z1: number, kind: ZoneKind) =>
  zones.push({ id, name, floor, rect: { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 }, kind });

const NAMES: Record<number, Record<string, string[]>> = {
  1: { N: ["K-Beauty", "Cafe & Bakery", "Department Store", "Electronics"], W: ["Bank", "Pharmacy", "Photo Studio"], E: ["Tech Flagship", "Detention Room", "Shoes"], S: ["Catcher Lounge", "-", "-", "Convenience"] },
  2: { N: ["Books", "Stationery", "Kids Stage", "Toys"], W: ["Sports", "Outdoor", "Fashion"], E: ["Jewellery", "Watches", "Menswear"], S: ["Womenswear", "Hobby", "Games", "Gifts"] },
  3: { N: ["Arcade", "Projection Room", "Cinema Lobby", "Bowling"], W: ["Karaoke", "Billiards", "Escape Rooms"], E: ["Gym", "Spa", "Pet Shop"], S: ["Korean BBQ", "Hot Pot", "Noodles", "Dessert"] },
};

for (const f of FLOORS) {
  // outer shell (L1 south wall has the Exit Gate opening x[-4,4])
  seg(f, -48, -31.75, 48, -31.75, "wall", true, 5, 0.5);
  seg(f, -47.75, -32, -47.75, 32, "wall", true, 5, 0.5);
  seg(f, 47.75, -32, 47.75, 32, "wall", true, 5, 0.5);
  if (f === 1) { seg(f, -48, 31.75, -4, 31.75, "wall", true, 5, 0.5); seg(f, 4, 31.75, 48, 31.75, "wall", true, 5, 0.5); }
  else seg(f, -48, 31.75, 48, 31.75, "wall", true, 5, 0.5);

  for (let i = 0; i < 4; i++) room(f, `L${f}-N${i + 1}`, NAMES[f].N[i], -24 + 12 * i, -12 + 12 * i, -32, -18, "S", 2);
  for (let i = 0; i < 4; i++) {
    if (f === 1 && (i === 1 || i === 2)) continue;
    room(f, `L${f}-S${i + 1}`, NAMES[f].S[i], -24 + 12 * i, -12 + 12 * i, 18, 32, "N", 2, f === 1 && i === 0 ? "lounge" : "shop");
  }
  for (let i = 0; i < 3; i++) {
    room(f, `L${f}-W${i + 1}`, NAMES[f].W[i], -48, -36, -18 + 12 * i, -6 + 12 * i, "E", 2);
    const jail = f === 1 && i === 1;
    room(f, `L${f}-E${i + 1}`, NAMES[f].E[i], 36, 48, -18 + 12 * i, -6 + 12 * i, "W", jail ? 1 : 2, jail ? "jail" : "shop");
  }
  zone(f, `L${f}-hall`, f === 1 ? "Central Plaza" : "Concourse", -36, 36, -18, 18, f === 1 ? "plaza" : "concourse");
  zone(f, `L${f}-lobNW`, "NW Stair Lobby", -48, -24, -32, -18, "lobby"); zone(f, `L${f}-lobNE`, "NE Stair Lobby", 24, 48, -32, -18, "lobby");
  zone(f, `L${f}-lobSW`, "SW Stair Lobby", -48, -24, 18, 32, "lobby"); zone(f, `L${f}-lobSE`, "SE Stair Lobby", 24, 48, 18, 32, "lobby");
  if (f === 1) zone(f, "L1-lobby", "Entrance Lobby", -12, 12, 18, 32, "lobby");
  for (const [px, pz] of [[-28, -9], [-28, 9], [28, -9], [28, 9], [0, -13], [0, 13]]) seg(f, px - 0.5, pz, px + 0.5, pz, "pillar", true, 5, 1);

  if (f >= 2) { // atrium void with see-through rails; gap for the EL-1 door
    seg(f, -16, -8, 16, -8, "balustrade", false, 1.1); seg(f, -16, 8, 8.5, 8, "balustrade", false, 1.1); seg(f, 11.5, 8, 16, 8, "balustrade", false, 1.1);
    seg(f, -16, -8, -16, 8, "balustrade", false, 1.1); seg(f, 16, -8, 16, 8, "balustrade", false, 1.1);
  }
  // EL-1 panoramic shaft (walls on N/E/W, door on S)
  seg(f, 8.5, 5, 11.5, 5, "glass", false, 4.5); seg(f, 8.5, 5, 8.5, 8, "glass", false, 4.5); seg(f, 11.5, 5, 11.5, 8, "glass", false, 4.5);
  gates.push({ id: `EL-1-door-${f}`, floor: f, rect: { x: 10, z: 8.2, w: 3, d: 0.4 }, h: 4, kind: "elevatorDoor", connectorId: "EL-1" });
}
// Catcher Lounge shutters (L1 S1, doors at x=-21,-15) and the Exit Gate
for (const x of [-21, -15]) gates.push({ id: `pen-${x}`, floor: 1, rect: { x, z: 18, w: 2.4, d: 0.4 }, h: 3, kind: "catcherPen" });
gates.push({ id: "exit-gate", floor: 1, rect: { x: 0, z: 31.75, w: 8, d: 0.5 }, h: 4, kind: "exit" });

const L = (floor: FloorId, x: number, z: number, yaw: number) => ({ floor, x, z, yaw });
const PI = Math.PI;
const connectors: Connector[] = [
  { kind: "stairs", id: "ST-SE-1", a: L(1, 42.4, 30.5, 0), b: L(2, 42.4, 25.5, 0), length: 12, width: 2 },
  { kind: "stairs", id: "ST-SE-2", a: L(2, 45.6, 30.5, 0), b: L(3, 45.6, 25.5, 0), length: 12, width: 2 },
  { kind: "escalator", id: "ESC-W1-up", pair: "ESC-W1", from: L(1, -21, 15, 0), to: L(2, -21, 5, 0), length: 10.4, belt: 0.65 },
  { kind: "escalator", id: "ESC-W1-dn", pair: "ESC-W1", from: L(2, -22.8, 5, PI), to: L(1, -22.8, 15, PI), length: 10.4, belt: 0.65 },
  { kind: "escalator", id: "ESC-W2-up", pair: "ESC-W2", from: L(2, -21, 3, 0), to: L(3, -21, -7, 0), length: 10.4, belt: 0.65 },
  { kind: "escalator", id: "ESC-W2-dn", pair: "ESC-W2", from: L(3, -22.8, -7, PI), to: L(2, -22.8, 3, PI), length: 10.4, belt: 0.65 },
  { kind: "elevator", id: "EL-1", bank: "EL-1", shaft: { x: 10, z: 6.5, w: 3, d: 3 }, doorSide: "S", floors: [1, 2, 3], capacity: 6, secPerFloor: 2.2, openSec: 1, dwellSec: 4, closeSec: 1.2 },
];

const spot = (id: string, kind: SpotKind, floor: FloorId, x: number, z: number, r: number, zoneId: string) => spots.push({ id, kind, floor, x, z, r, zoneId });
const HIDE: Record<number, string[]> = { 1: ["W1", "W3", "N1", "E3"], 2: ["W2", "E1", "N2", "S3"], 3: ["W1", "E3", "N4", "S2"] };
for (const f of FLOORS) HIDE[f].forEach((rid, k) => {
  const r = rooms.find((q) => q.id === `L${f}-${rid}`)!;
  spot(`hide_${f}_${k + 1}`, "ballHide", f, r.cx, r.cz, 1.4, r.id);
});
spot("ball_rack", "ballRack", 1, 0, 0, 2, "L1-hall");
spot("station_a", "station", 3, -6, -25, 1.8, "L3-N2");
spot("station_b", "station", 2, 6, -25, 1.8, "L2-N3");
spot("exit_console", "exitConsole", 1, 0, 27, 1.5, "L1-lobby");
spot("jail_rescue", "jailRescue", 1, 33, 0, 1.5, "L1-hall");

const sp = (floor: FloorId, x: number, z: number, yaw = 0): Spawn => ({ floor, x, z, yaw });
const runner = [sp(1, 30, -12), sp(1, 24, 8), sp(2, -12, 12), sp(2, 12, -12), sp(3, -20, -12), sp(3, 20, 12), sp(3, 0, -12)];
const catcher = [sp(1, -20, 26), sp(1, -18, 26), sp(1, -16, 26)];
const slots: Spawn[] = [];
for (const z of [-3, 0, 3]) for (const x of [39.5, 42, 44.5]) slots.push(sp(1, x, z, PI / 2));

// ---- nav nodes: 3 m grid on clear floor + landings + spots ----
const voidRect: Rect = { x: 0, z: 0, w: 32, d: 16 };
function clearOf(f: FloorId, x: number, z: number, m: number) {
  for (const s of solids) {
    if (s.floor !== f) continue;
    const dx = Math.max(Math.abs(x - s.x) - s.w / 2, 0), dz = Math.max(Math.abs(z - s.z) - s.d / 2, 0);
    if (dx * dx + dz * dz < m * m) return false;
  }
  for (const g of gates) {
    if (g.floor !== f || g.kind === "catcherPen") continue;
    const dx = Math.max(Math.abs(x - g.rect.x) - g.rect.w / 2, 0), dz = Math.max(Math.abs(z - g.rect.z) - g.rect.d / 2, 0);
    if (dx * dx + dz * dz < m * m) return false;
  }
  return true;
}
const nav: NavNode[] = [];
const zoneAt = (f: FloorId, x: number, z: number) => zones.find((q) => q.floor === f && Math.abs(x - q.rect.x) <= q.rect.w / 2 && Math.abs(z - q.rect.z) <= q.rect.d / 2 && q.kind !== "concourse" && q.kind !== "plaza")?.id;
for (const f of FLOORS) for (let x = -45; x <= 45; x += 3) for (let z = -30; z <= 30; z += 3) {
  if (f >= 2 && Math.abs(x) <= 17 && Math.abs(z) <= 9) continue;
  if (!clearOf(f, x, z, 0.8)) continue;
  nav.push({ id: nav.length, floor: f, x, z, zoneId: zoneAt(f, x, z) });
}
for (const c of connectors) {
  const ls = c.kind === "stairs" ? [c.a, c.b] : c.kind === "escalator" ? [c.from, c.to] : [];
  for (const l of ls) nav.push({ id: nav.length, floor: l.floor, x: l.x, z: l.z });
}
for (const s of spots) nav.push({ id: nav.length, floor: s.floor, x: s.x, z: s.z, zoneId: s.zoneId });

export const mallGeometry: LevelGeometry = {
  id: "mall-slice", version: 1, activeFloors: FLOORS, bounds: { x: 0, z: 0, w: 96, d: 64 },
  solids, gates, voids: [{ id: "atrium", floors: [2, 3], rect: voidRect, sightZone: { x: 0, z: 0, w: 40, d: 24 } }],
  connectors, zones, spots, nav, spawns: { runner, catcher },
  jail: { floor: 1, room: { x: 42, z: 0, w: 12, d: 12 }, door: { x: 36, z: 0, w: 0.4, d: 3 }, rescue: spots.find((s) => s.id === "jail_rescue")!, slots },
};
export const elevatorPanel = (e: { shaft: Rect; doorSide: "N" | "S" | "E" | "W" }) => {
  const o = 1.0, h = e.shaft;
  return e.doorSide === "S" ? { x: h.x + 2.2, z: h.z + h.d / 2 + o } : e.doorSide === "N" ? { x: h.x + 2.2, z: h.z - h.d / 2 - o }
    : e.doorSide === "E" ? { x: h.x + h.w / 2 + o, z: h.z + 2.2 } : { x: h.x - h.w / 2 - o, z: h.z + 2.2 };
};
