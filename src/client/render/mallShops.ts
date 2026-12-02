import type { FloorId, LevelData, Rect, ShopDress, ShopArchetype, Zone } from "../../shared/level/types";
import { ARCHETYPE_LOOK, SIGNS, archetypeFor } from "../../shared/level/mall.dressing";
import { GeoBin, rgb } from "./geoBin";
import { warmFonts } from "./textures";
import * as THREE from "three";

export const SHOP_KINDS = new Set(["shop", "supermarket", "foodCourt", "cinema", "kids", "lounge", "jail"]);
export interface Edge { side: "N" | "S" | "E" | "W"; yaw: number }
export interface Shop extends ShopDress { zone: Zone; edge: Edge["side"] }

const EDGE_YAW = { N: 0, S: Math.PI, W: Math.PI / 2, E: -Math.PI / 2 } as const;
const inR = (r: Rect, x: number, z: number, pad = 0) => Math.abs(x - r.x) <= r.w / 2 + pad && Math.abs(z - r.z) <= r.d / 2 + pad;

/** Dressing entries from data when present, else derived from zone names + the shopfront solids on the zone's edges. */
export function deriveShops(level: LevelData): Shop[] {
  const out: Shop[] = [];
  const byZone = new Map(level.dressing.shops.map((s) => [s.zoneId, s]));
  for (const z of level.zones) {
    if (!SHOP_KINDS.has(z.kind)) continue;
    const r = z.rect;
    const sf = level.solids.filter((s) => s.floor === z.floor && s.kind === "shopfront");
    const score: Record<Edge["side"], number> = { N: 0, S: 0, E: 0, W: 0 };
    for (const s of sf) {
      if (!inR(r, s.x, s.z, 0.6)) continue;
      if (Math.abs(s.z - (r.z - r.d / 2)) < 0.6 && s.w >= s.d) score.N += s.w;
      if (Math.abs(s.z - (r.z + r.d / 2)) < 0.6 && s.w >= s.d) score.S += s.w;
      if (Math.abs(s.x - (r.x - r.w / 2)) < 0.6 && s.d > s.w) score.W += s.d;
      if (Math.abs(s.x - (r.x + r.w / 2)) < 0.6 && s.d > s.w) score.E += s.d;
    }
    let side = (Object.keys(score) as Edge["side"][]).sort((a, b) => score[b] - score[a])[0];
    if (score[side] === 0) {
      // facing a concourse/plaza/lobby neighbour
      const open = level.zones.filter((o) => o.floor === z.floor && (o.kind === "concourse" || o.kind === "plaza" || o.kind === "lobby"));
      const probe = { N: [r.x, r.z - r.d / 2 - 1.5], S: [r.x, r.z + r.d / 2 + 1.5], W: [r.x - r.w / 2 - 1.5, r.z], E: [r.x + r.w / 2 + 1.5, r.z] } as const;
      side = (Object.keys(probe) as Edge["side"][]).find((k) => open.some((o) => inR(o.rect, probe[k][0], probe[k][1]))) ?? "N";
    }
    const ez = side === "N" ? r.z - r.d / 2 : side === "S" ? r.z + r.d / 2 : r.z;
    const ex = side === "W" ? r.x - r.w / 2 : side === "E" ? r.x + r.w / 2 : r.x;
    const len = side === "N" || side === "S" ? r.w : r.d;
    const d = byZone.get(z.id);
    const spec = SIGNS[z.name];
    const arch: ShopArchetype = d?.archetype ?? archetypeFor(z.name);
    out.push(d ? { ...d, zone: z, edge: side } : {
      shopId: z.id, zoneId: z.id, archetype: arch, zone: z, edge: side,
      frontage: { x: ex, z: ez, yaw: EDGE_YAW[side], w: len },
      sign: { text: spec?.text ?? z.name.toUpperCase(), lang: spec?.lang ?? "en", style: spec?.style ?? "backlit", colour: spec?.colour ?? 0xffffff, w: Math.min(len * 0.8, 7.5), h: 0.85 },
      interiorLazy: true, props: [],
    });
  }
  return out;
}

// ---------------------------------------------------------------- sign atlas
const CELL_W = 512, CELL_H = 64, COLS = 4, ROWS = 16;
export interface SignAtlas { texture: THREE.CanvasTexture; uv(i: number): [number, number, number, number] }
export async function buildSignAtlas(shops: Shop[]): Promise<SignAtlas> {
  await warmFonts();
  const c = document.createElement("canvas"); c.width = CELL_W * COLS; c.height = CELL_H * ROWS;
  const g = c.getContext("2d")!;
  const font = (px: number) => `${px}px "Black Han Sans","Jua","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",system-ui,sans-serif`;
  const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
  shops.slice(0, COLS * ROWS).forEach((s, i) => {
    const x = (i % COLS) * CELL_W, y = Math.floor(i / COLS) * CELL_H;
    const col = hex(s.sign.colour);
    g.save(); g.translate(x, y);
    if (s.sign.style === "painted") { g.fillStyle = col; g.fillRect(0, 0, CELL_W, CELL_H); g.fillStyle = "#14161c"; }
    else { g.fillStyle = s.sign.style === "neon" ? "#0d0f16" : "#171b24"; g.fillRect(0, 0, CELL_W, CELL_H); g.fillStyle = col; g.shadowColor = col; g.shadowBlur = s.sign.style === "neon" ? 14 : 5; }
    g.textAlign = "center"; g.textBaseline = "middle";
    let px = 46; g.font = font(px);
    const wMax = CELL_W - 40, w = g.measureText(s.sign.text).width;
    if (w > wMax) { px = Math.floor((px * wMax) / w); g.font = font(px); }
    g.fillText(s.sign.text, CELL_W / 2, CELL_H / 2 + 3);
    if (s.sign.style === "neon") { g.shadowBlur = 0; g.strokeStyle = col; g.lineWidth = 3; g.strokeRect(5, 5, CELL_W - 10, CELL_H - 10); }
    g.restore();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return {
    texture: tex,
    uv(i) {
      const cx = (i % COLS) * CELL_W, cy = Math.floor(i / COLS) * CELL_H, W = CELL_W * COLS, H = CELL_H * ROWS;
      return [(cx + 1) / W, 1 - (cy + CELL_H - 1) / H, (cx + CELL_W - 1) / W, 1 - (cy + 1) / H];
    },
  };
}

// ---------------------------------------------------------------- interiors
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const PRODUCT = [0xe8e2d6, 0xc8553d, 0x3d6fb5, 0xe0b04a, 0x5e9c6b, 0x8c6bb1, 0xd9d9d9, 0x2f2f33];
const ARCH_COLORS: Partial<Record<ShopArchetype, number[]>> = {
  toys: [0xf2c94c, 0xeb5757, 0x2f80ed, 0x27ae60, 0xbb6bd9], kids: [0x7cc4a4, 0xf2c94c, 0xf2994a, 0x56ccf2], fashion: [0xe8dccb, 0x2f2f33, 0xb35c44, 0x6f7f95, 0xf4f1ea],
  beauty: [0xf0c9c9, 0xffffff, 0xd98aa0, 0xe8d7c3], books: [0x6d5b4a, 0x3f5f7f, 0x9c4a3a, 0xd9c7a0, 0x4f6f4f],
};

/** Wall-hugging furniture only (nothing in the middle: the sim has no collision for it). `front` = frontage edge of the zone. */
export function buildInterior(shop: Shop, level: LevelData, bin: GeoBin) {
  const z = shop.zone, r = z.rect, y0 = (z.floor - 1) * 5;
  const look = ARCHETYPE_LOOK[shop.archetype];
  const R = rng(hash(shop.shopId));
  const pal = ARCH_COLORS[shop.archetype] ?? PRODUCT;
  const spots = level.spots.filter((s) => s.floor === z.floor && inR(r, s.x, s.z, 1));
  const free = (x: number, zz: number, rad: number) => spots.every((s) => Math.hypot(s.x - x, s.z - zz) > s.r + rad);
  const solids = level.solids.filter((s) => s.floor === z.floor && s.kind !== "wall" && s.kind !== "shopfront" && inR(r, s.x, s.z, 0));
  const clear = (x: number, zz: number, rad: number) => free(x, zz, rad) && solids.every((s) => Math.abs(s.x - x) > s.w / 2 + rad && Math.abs(s.z - zz) > s.d / 2 + rad);
  const T = 0.2; // wall thickness allowance
  const x0 = r.x - r.w / 2 + T, x1 = r.x + r.w / 2 - T, zA = r.z - r.d / 2 + T, zB = r.z + r.d / 2 - T;
  const e = shop.edge;
  const accent = rgb(look.accent);

  // back wall accent panel (opposite the frontage)
  const back = e === "N" ? "S" : e === "S" ? "N" : e === "E" ? "W" : "E";
  const wallBox = (side: string, along: number, span: number, depth: number, ya: number, yb: number, c: number | [number, number, number], key = "prop") => {
    // along = coordinate along the wall (x for N/S, z for E/W); box hugs the wall of `side`
    const col = typeof c === "number" ? rgb(c) : c;
    if (side === "N") bin.box(key, along - span / 2, ya, zA, along + span / 2, yb, zA + depth, col, 0b111111);
    else if (side === "S") bin.box(key, along - span / 2, ya, zB - depth, along + span / 2, yb, zB, col, 0b111111);
    else if (side === "W") bin.box(key, x0, ya, along - span / 2, x0 + depth, yb, along + span / 2, col, 0b111111);
    else bin.box(key, x1 - depth, ya, along - span / 2, x1, yb, along + span / 2, col, 0b111111);
  };
  const wallPos = (side: string, along: number, depth: number): [number, number] => side === "N" ? [along, zA + depth / 2] : side === "S" ? [along, zB - depth / 2] : side === "W" ? [x0 + depth / 2, along] : [x1 - depth / 2, along];
  const alongRange = (side: string): [number, number] => (side === "N" || side === "S" ? [x0 + 0.6, x1 - 0.6] : [zA + 0.6, zB - 0.6]);
  const dark = rgb(0x24262b), wood = rgb(0x9a7451);

  wallBox(back, side2c(back, r), side2len(back, r) - 0.6, 0.05, 0.05, 3.6, accent, "prop");
  const isArcade = shop.archetype === "arcade", isElec = shop.archetype === "electronics";
  const sides = [back, ...(e === "N" || e === "S" ? ["W", "E"] : ["N", "S"])];
  for (const side of sides) {
    const [a0, a1] = alongRange(side);
    const step = shop.archetype === "supermarket" ? 1.4 : 1.8;
    const n = Math.max(1, Math.floor((a1 - a0) / step));
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + 0.5) * ((a1 - a0) / n);
      // keep 3 m around the middle of the frontage-side walls open? side walls run front-to-back: skip the first 2 m near the door
      if ((side !== back) && Math.abs(a - (side === "W" || side === "E" ? (e === "N" ? r.z - r.d / 2 : r.z + r.d / 2) : 0)) < 2.2 && (side === "W" || side === "E")) continue;
      const [px, pz] = wallPos(side, a, 0.4);
      if (!clear(px, pz, 0.5)) continue;
      const span = (a1 - a0) / n - 0.15;
      if (isArcade) {
        wallBox(side, a, Math.min(span, 1.0), 0.8, 0, 1.8, dark);
        wallBox(side, a, Math.min(span, 0.8), 0.06, 1.05, 1.55, rgb([0xff4fa8, 0x4fe0ff, 0xa6ff3d, 0xffb12e][(i + side.length) % 4], 1.6), "glow");
      } else if (isElec) {
        wallBox(side, a, span, 0.35, 0, 0.9, rgb(0x2f343d));
        wallBox(side, a, span * 0.9, 0.05, 1.1, 2.2, rgb(0x6fb8ff, 1.4), "glow");
      } else {
        wallBox(side, a, span, 0.4, 0, 2.2, wood, "prop");
        // product bands on shelf rows
        for (let row = 0; row < 4; row++) wallBox(side, a, span * 0.92, 0.3, 0.3 + row * 0.5, 0.62 + row * 0.5, pal[Math.floor(R() * pal.length)]);
      }
    }
  }
  // service/cash counter next to the back wall
  const [a0, a1] = alongRange(back);
  const ca = a0 + (a1 - a0) * (0.25 + R() * 0.5);
  const [cx, cz] = wallPos(back, ca, 1.8);
  if (clear(cx, cz, 1.2)) {
    const horiz = back === "N" || back === "S";
    const sw = horiz ? 2.4 : 0.8, sd = horiz ? 0.8 : 2.4;
    bin.box("prop", cx - sw / 2, 0, cz - sd / 2, cx + sw / 2, 0.95, cz + sd / 2, rgb(0xe9e4da), 0b111111);
    bin.box("prop", cx - sw / 2, 0.95, cz - sd / 2, cx + sw / 2, 1.0, cz + sd / 2, rgb(0x20242a), 0b111111);
    bin.box("glow", cx - sw / 2 + 0.05, 0.1, cz - sd / 2 + 0.05, cx + sw / 2 - 0.05, 0.14, cz + sd / 2 - 0.05, rgb(look.accent, 1.4), 0b111111);
  }
  // pendant lamps / tint strip for food + cafe
  if (shop.archetype === "cafe" || shop.archetype === "restaurant") {
    for (let i = 0; i < 4; i++) {
      const px = r.x + (R() - 0.5) * (r.w - 3), pz = r.z + (R() - 0.5) * (r.d - 3);
      bin.box("glow", px - 0.2, 2.9, pz - 0.2, px + 0.2, 3.15, pz + 0.2, rgb(0xffc67a, 2.2), 0b111111);
      bin.box("prop", px - 0.01, 3.15, pz - 0.01, px + 0.01, 4.1, pz + 0.01, dark, 0b111111);
    }
  }
  void y0;
}
const side2c = (s: string, r: Rect) => (s === "N" || s === "S" ? r.x : r.z);
const side2len = (s: string, r: Rect) => (s === "N" || s === "S" ? r.w : r.d);
export type { FloorId };
