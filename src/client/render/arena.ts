import * as THREE from "three";
import { makeMap } from "../../shared/game";
import { Batch, col, type RGB } from "./batch";
import {
  awningTexture, ceilingTexture, floorTextures, glowPoolTexture, hazardJailTexture, jailFloorTexture, medallionTexture,
  signAtlas, wallTexture, warmFonts, windowAtlas,
} from "./textures";

export interface FootprintReport { index: number; kind: string; box: { x: number; z: number; w: number; d: number }; meshW: number; meshD: number; maxDev: number }
export interface Arena { group: THREE.Group; verifyFootprints(): FootprintReport[]; dispose(): void }

type Box = ReturnType<typeof makeMap>["map"][number];

function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const PASTELS = [0xff9ec7, 0x8ff0cf, 0xffe66d, 0x8fd3ff, 0xc9b3ff, 0xffb88c, 0xb8f26a, 0xff8f8f, 0x6fe7e0];
const PRODUCT = [0xff5fa2, 0xffd24d, 0x4fd6ff, 0x7be07b, 0xc58bff, 0xff8a5f, 0xffffff, 0xff4f5e, 0x4f7bff, 0xfff0a8, 0x6fe7e0];
const LEAF = [0x2fb86a, 0x3fd47a, 0x1f9d5a, 0x58e08a];
const NEON = { pink: 0xff4fa8, cyan: 0x4fe0ff, amber: 0xffb12e, violet: 0xa06bff, lime: 0xa6ff3d, red: 0xff3b30 };

type ShelfKind = "grocery" | "fridge" | "clothes" | "toys" | "checkout";
const SHELF_LAYOUT: { kind: ShelfKind; body: number; sign: number }[] = [
  { kind: "grocery", body: 0xff9ec7, sign: 7 }, { kind: "fridge", body: 0x9fe9ff, sign: 8 }, { kind: "grocery", body: 0xffe66d, sign: 9 }, { kind: "grocery", body: 0xc9b3ff, sign: 13 },
  { kind: "clothes", body: 0xffb88c, sign: 1 }, { kind: "grocery", body: 0x8ff0cf, sign: 0 }, { kind: "toys", body: 0x8fd3ff, sign: 4 }, { kind: "clothes", body: 0xff9ec7, sign: 14 },
  { kind: "grocery", body: 0xb8f26a, sign: 12 }, { kind: "checkout", body: 0xffe66d, sign: 5 }, { kind: "checkout", body: 0xff9ec7, sign: 5 }, { kind: "grocery", body: 0x8fd3ff, sign: 3 },
];

interface Inst { m: THREE.Matrix4; c: THREE.Color }

export async function buildArena(): Promise<Arena> {
  await warmFonts();
  const mapData = makeMap();
  const boxes = mapData.map;
  const [jx, jz] = mapData.jail;
  const W = mapData.bounds.w, D = mapData.bounds.d, H = 3;
  const hx = W / 2 - 0.25, hz = D / 2 - 0.25; // inner wall faces
  const r = rng(1234);
  const b = new Batch();
  const group = new THREE.Group(); group.name = "arena";
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T) => { disposables.push(o); return o; };

  // ---- textures & materials ----
  const floorT = floorTextures(); Object.values(floorT).forEach(track);
  const signs = signAtlas(); track(signs.texture);
  const wins = windowAtlas(); track(wins.texture);
  const awnT = track(awningTexture());
  const ceilT = track(ceilingTexture());
  const glowT = track(glowPoolTexture());
  const medT = track(medallionTexture());
  const jailFloorT = track(jailFloorTexture());
  const wallTex = {
    n: track(wallTexture("#ffc9e0", "#ff8fbd")), s: track(wallTexture("#b9f3dc", "#6fdcb0")),
    w: track(wallTexture("#dccdff", "#b497ff")), e: track(wallTexture("#fff0a8", "#ffcf5a")),
  };
  const jailOut = track(hazardJailTexture(true)), jailIn = track(hazardJailTexture(false));

  const std = (o: THREE.MeshStandardMaterialParameters) => track(new THREE.MeshStandardMaterial(o));
  const materials: Record<string, THREE.Material> = {
    paint: std({ vertexColors: true, roughness: 0.55 }),
    lacquer: std({ vertexColors: true, roughness: 0.18, envMapIntensity: 1.6 }),
    metal: std({ vertexColors: true, roughness: 0.28, metalness: 0.95, envMapIntensity: 1.6 }),
    glow: track(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })),
    signs: track(new THREE.MeshBasicMaterial({ map: signs.texture, vertexColors: true, toneMapped: false })),
    windows: std({ map: wins.texture, emissiveMap: wins.texture, emissive: 0xffffff, emissiveIntensity: 0.85, vertexColors: true, roughness: 0.3 }),
    awning: std({ map: awnT, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }),
    wallN: std({ map: wallTex.n, vertexColors: true, roughness: 0.75 }), wallS: std({ map: wallTex.s, vertexColors: true, roughness: 0.75 }),
    wallW: std({ map: wallTex.w, vertexColors: true, roughness: 0.75 }), wallE: std({ map: wallTex.e, vertexColors: true, roughness: 0.75 }),
    jailOut: std({ map: jailOut, vertexColors: true, roughness: 0.7 }), jailIn: std({ map: jailIn, vertexColors: true, roughness: 0.7 }),
    ceiling: std({ map: ceilT, emissiveMap: ceilT, emissive: 0xfff6fb, emissiveIntensity: 0.6, vertexColors: true, roughness: 0.9 }),
    jailFloor: std({ map: jailFloorT, vertexColors: true, roughness: 0.3, envMapIntensity: 1.2 }),
    pools: track(new THREE.MeshBasicMaterial({ map: glowT, vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
    medallion: std({ map: medT, vertexColors: true, roughness: 0.25, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, envMapIntensity: 1.2 }),
  };
  const flags: Record<string, { cast?: boolean; receive?: boolean }> = {
    paint: { cast: true }, lacquer: { cast: true }, metal: { cast: true }, glow: { receive: false }, signs: { receive: false }, windows: {}, awning: { cast: true },
    ceiling: { receive: false }, pools: { receive: false }, medallion: {},
  };

  // ---- instanced stock (products, garments, balls) ----
  const instBox: Inst[] = [], instCyl: Inst[] = [], instBall: Inst[] = [];
  const tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(), tmpE = new THREE.Euler();
  const pushInst = (list: Inst[], x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number, color: number) => {
    tmpQ.setFromEuler(tmpE.set(0, ry, 0)); tmpV.set(x, y, z); tmpS.set(sx, sy, sz);
    list.push({ m: new THREE.Matrix4().compose(tmpV, tmpQ, tmpS), c: new THREE.Color(color) });
  };
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];

  const SHELF_Y = [0.34, 0.76, 1.18, 1.56];
  function stockSide(cx: number, cz: number, side: number, kind: ShelfKind) {
    SHELF_Y.forEach((y, li) => {
      if (kind === "clothes" && li > 1) return; // upper levels hold hanging garments
      const maxH = li === 3 ? 0.17 : 0.3;
      for (let row = 0; row < 2; row++) {
        let x = cx - 2.55;
        const zz = cz + side * (0.2 + row * 0.2);
        while (x < cx + 2.5) {
          const t = r();
          if (kind === "toys") {
            if (t < 0.4) { const rad = 0.07 + r() * 0.05; pushInst(instBall, x + rad, y + 0.02 + rad, zz, rad, rad, rad, 0, pick(PRODUCT)); x += rad * 2 + 0.03; }
            else { const s = 0.12 + r() * 0.1, h = Math.min(maxH, s); pushInst(instBox, x + s / 2, y + 0.02 + h / 2, zz, s, h, s, r() * 0.4 - 0.2, pick(PRODUCT)); x += s + 0.025; }
          } else if (kind === "fridge" || t < 0.4) {
            const bottle = r() < 0.5, rad = bottle ? 0.038 : 0.05, h = Math.min(maxH, bottle ? 0.26 : 0.14);
            pushInst(instCyl, x + rad, y + 0.02 + h / 2, zz, rad, h, rad, 0, pick(PRODUCT)); x += rad * 2 + 0.012;
          } else if (kind === "clothes") {
            const w = 0.3 + r() * 0.1, h = Math.min(maxH, 0.05 + r() * 0.1);
            pushInst(instBox, x + w / 2, y + 0.02 + h / 2, zz, w, h, 0.3, 0, pick(PASTELS)); x += w + 0.04;
          } else {
            const w = 0.1 + r() * 0.1, h = Math.min(maxH, 0.2 + r() * 0.12), d = 0.1 + r() * 0.06;
            pushInst(instBox, x + w / 2, y + 0.02 + h / 2, zz, w, h, d, 0, pick(PRODUCT)); x += w + 0.015 + r() * 0.03;
          }
        }
      }
    });
  }

  const dark = col(0x2a2540), white = col(0xfffaff), gold = col(0xffd24d);

  function plant(x: number, y: number, z: number, s = 1) {
    b.cyl("lacquer", 0.17 * s, 0.12 * s, 0.3 * s, x, y, z, col(pick([0xffffff, 0xff9ec7, 0xffe66d, 0x8fd3ff])), 14, false);
    for (let i = 0; i < 11; i++) { // fern-like fan of tilted blade ellipsoids
      const g = new THREE.IcosahedronGeometry(1, 1);
      const len = (0.3 + r() * 0.16) * s;
      g.scale(0.045 * s, len, 0.13 * s); g.translate(0, len, 0);
      g.rotateZ(0.25 + r() * 0.65); g.rotateY((i / 11) * 6.283 + r() * 0.4); g.translate(x, y + 0.28 * s, z);
      b.add("paint", g, col(pick(LEAF)), false);
    }
  }

  // ---- shelving, shop fixtures ----
  const shelfBoxes: { box: Box; idx: number }[] = [];
  const pillars: { box: Box; idx: number }[] = [];
  const jailBoxes: { box: Box; idx: number }[] = [];
  const wallBoxes: { box: Box; idx: number }[] = [];
  boxes.forEach((bx, idx) => {
    if (idx < 4) wallBoxes.push({ box: bx, idx });
    else if (bx.w === 5.5 && bx.d === 1.2) shelfBoxes.push({ box: bx, idx });
    else if (bx.w === 1.2 && bx.d === 1.2) pillars.push({ box: bx, idx });
    else jailBoxes.push({ box: bx, idx });
  });
  const kindOfIdx = new Map<number, string>();

  shelfBoxes.forEach(({ box: s, idx }, i) => {
    const L = SHELF_LAYOUT[i % SHELF_LAYOUT.length];
    kindOfIdx.set(idx, L.kind);
    b.owner = idx; b.at(s.x, 0, s.z);
    const body = col(L.body), light = col(0xfffaf4);
    if (L.kind === "checkout") {
      // counter: lacquer body, dark glossy top, conveyor, register, overhead frame
      b.box("lacquer", 5.5, 0.93, 1.2, 0, 0, 0, body);
      b.box("paint", 5.5, 0.08, 1.2, 0, 0.93, 0, dark);
      b.box("paint", 3.2, 0.03, 0.4, -0.9, 1.01, -0.28, col(0x3b3550), false);
      for (let k = 0; k < 12; k++) b.box("paint", 0.02, 0.032, 0.4, -2.4 + k * 0.27, 1.012, -0.28, col(0x5a5470), false);
      b.box("glow", 5.3, 0.04, 0.03, 0, 0.35, 0.605, col(i % 2 ? NEON.cyan : NEON.pink, 1.8), false);
      b.box("glow", 5.3, 0.04, 0.03, 0, 0.35, -0.605, col(i % 2 ? NEON.cyan : NEON.pink, 1.8), false);
      b.box("paint", 0.5, 0.18, 0.4, 1.7, 1.01, 0.22, white); b.box("glow", 0.36, 0.2, 0.02, 1.7, 1.2, 0.04, col(0x7ffcff, 1.6), false);
      b.box("glow", 0.5, 0.01, 0.01, -2.3, 1.04, -0.28, col(NEON.red, 2.5), false);
      for (let k = 0; k < 3; k++) b.box("lacquer", 0.42, 0.1, 0.3, -2.25, 1.01 + k * 0.11, 0.25, col(PASTELS[(i + k * 3) % PASTELS.length]), false);
      for (const sx of [-2.7, 2.7]) b.box("lacquer", 0.1, 1.1, 1.2, sx, 0.93, 0, white, true);
      b.box("lacquer", 5.5, 0.12, 1.2, 0, 1.88, 0, body);
      b.box("glow", 5.2, 0.03, 0.9, 0, 1.86, 0, col(0xfff3d8, 1.6), false);
    } else {
      b.box("paint", 5.3, 0.12, 1.1, 0, 0, 0, dark);
      for (const sx of [-2.7, 2.7]) b.box("lacquer", 0.1, 1.78, 1.2, sx, 0, 0, body);
      b.box("lacquer", 5.5, 0.22, 1.2, 0, 1.78, 0, body);
      if (L.kind === "fridge") {
        b.box("glow", 5.3, 1.66, 0.05, 0, 0.12, 0, col(0xcff4ff, 1.15));
        for (let k = 0; k < 7; k++) for (const sd of [-1, 1]) b.box("metal", 0.05, 1.66, 0.05, -2.64 + k * 0.88, 0.12, sd * 0.56, white, false);
      } else b.box("lacquer", 5.3, 1.66, 0.05, 0, 0.12, 0, light);
      if (L.kind === "clothes") {
        for (const sd of [-1, 1]) {
          b.cyl("metal", 0.016, 0.016, 5.3, 0, 1.52, sd * 0.3, white, 8, true, "x");
          for (let k = 0; k < 40; k++) {
            const gx = -2.55 + k * 0.128 + r() * 0.01;
            pushInst(instBox, s.x + gx, 1.1 + 0.0, s.z + sd * 0.3, 0.38, 0.8, 0.05, (r() - 0.5) * 0.5, pick(PASTELS));
          }
        }
        for (const y of [0.34, 0.76]) for (const sd of [-1, 1]) b.box("lacquer", 5.3, 0.03, 0.5, 0, y, sd * 0.275, light, false);
      } else {
        for (const y of SHELF_Y) for (const sd of [-1, 1]) {
          b.box("lacquer", 5.3, 0.03, 0.5, 0, y, sd * 0.275, light, false);
          b.box("glow", 5.3, 0.035, 0.012, 0, y - 0.02, sd * 0.535, col(L.kind === "fridge" ? 0x9fe9ff : PASTELS[(i + y * 5 | 0) % PASTELS.length], 1.4), false);
        }
      }
      b.box("glow", 5.0, 0.05, 0.012, 0, 1.84, 0.605, col(NEON.pink, 1.7), false); b.box("glow", 5.0, 0.05, 0.012, 0, 1.84, -0.605, col(NEON.cyan, 1.7), false);
    }
    // hanging aisle billboard on top (decor, not part of footprint)
    b.owner = -1;
    const cell = signs.cells[L.sign], neon = col(0x1a0f33);
    for (const sd of [-1, 1]) {
      b.quad("signs", 2.2, 0.55, 0, 2.38, sd * 0.034, col(0xffffff, 1.55), cell, false, sd > 0 ? 0 : Math.PI);
    }
    b.box("paint", 2.28, 0.63, 0.05, 0, 2.06, 0, neon);
    b.box("metal", 0.04, 0.15, 0.04, -0.9, 2.0, 0, white); b.box("metal", 0.04, 0.15, 0.04, 0.9, 2.0, 0, white);
    if (L.kind !== "checkout") {
      plant(-2.15, 2.0, 0, 0.9); plant(2.15, 2.0, 0, 1.0);
      if (i % 2) plant(1.35, 2.0, 0, 0.7);
    }
    b.reset();
    if (L.kind !== "checkout") for (const sd of [-1, 1]) stockSide(s.x, s.z, sd, L.kind);
  });
  b.owner = -1;

  // ---- pillars ----
  pillars.forEach(({ box: p, idx }, i) => {
    b.owner = idx; b.at(p.x, 0, p.z);
    const tint = [0xff9ec7, 0x8ff0cf, 0xc9b3ff, 0xffe66d, 0x8fd3ff][i % 5];
    b.box("metal", 1.2, 0.22, 1.2, 0, 0, 0, gold);
    b.box("lacquer", 1.12, 0.1, 1.12, 0, 0.22, 0, white);
    b.box("lacquer", 1.06, 2.28, 1.06, 0, 0.32, 0, col(tint));
    b.box("lacquer", 1.2, 0.1, 1.2, 0, 2.6, 0, white);
    b.box("metal", 1.2, 0.3, 1.2, 0, 2.7, 0, gold);
    b.owner = -1;
    for (const [cx, cz] of [[-0.53, -0.53], [0.53, -0.53], [-0.53, 0.53], [0.53, 0.53]]) b.box("glow", 0.04, 2.28, 0.04, cx, 0.32, cz, col([NEON.pink, NEON.cyan, NEON.amber, NEON.violet, NEON.lime][i % 5], 1.9), false);
    for (let f = 0; f < 4; f++) {
      b.at(p.x, 0, p.z, (f * Math.PI) / 2);
      b.quad("signs", 0.95, 0.24, 0, 1.95, 0.55, col(0xffffff, 1.5), signs.cells[[10, 15, 11, 10][f]]);
      b.box("paint", 1.0, 0.29, 0.02, 0, 1.805, 0.53, col(0x1a0f33), false);
    }
    b.reset();
  });

  // ---- outer walls (collision boxes 0-3) ----
  const wallDefs = [
    { key: "wallN", dir: [0, -1] }, { key: "wallS", dir: [0, 1] }, { key: "wallW", dir: [-1, 0] }, { key: "wallE", dir: [1, 0] },
  ];
  wallBoxes.forEach(({ box: w, idx }, i) => {
    b.owner = idx; b.reset();
    b.box("paint", w.w, w.h, w.d, w.x, 0, w.z, col(0xfff0fa));
    b.owner = -1;
    const key = wallDefs[i].key;
    const off = 0.003;
    if (i < 2) {
      const z = (i === 0 ? -1 : 1) * (hz - off);
      b.tiled(key, W, H, W / 4, 1, 0, H / 2, z, [1, 1, 1], i === 0 ? 0 : Math.PI);
    } else {
      const x = (i === 2 ? -1 : 1) * (hx - off);
      b.tiled(key, D, H, D / 4, 1, x, H / 2, 0, [1, 1, 1], i === 2 ? Math.PI / 2 : -Math.PI / 2);
    }
  });
  // cove neon at the wall tops
  const coveCol = [NEON.pink, NEON.cyan, NEON.amber, NEON.violet];
  b.reset();
  b.box("glow", W - 0.6, 0.05, 0.06, 0, 2.93, -(hz - 0.04), col(coveCol[0], 2), false);
  b.box("glow", W - 0.6, 0.05, 0.06, 0, 2.93, hz - 0.04, col(coveCol[1], 2), false);
  b.box("glow", 0.06, 0.05, D - 0.6, -(hx - 0.04), 2.93, 0, col(coveCol[3], 2), false);
  b.box("glow", 0.06, 0.05, D - 0.6, hx - 0.04, 2.93, 0, col(coveCol[2], 2), false);

  // ---- shopfronts on the wall faces (thin decor, <= 0.14 m deep; awnings overhead) ----
  const shopCols = [0xff7fb5, 0x7fe0c0, 0xffd24d, 0xb497ff, 0x7fcfff, 0xffa070];
  const shopNeon = [NEON.pink, NEON.cyan, NEON.amber, NEON.violet, NEON.lime, NEON.red];
  let shopN = 0;
  function shop(px: number, pz: number, ry: number, signCell: number, winCell: number) {
    const sc = shopCols[shopN % shopCols.length], nc = shopNeon[shopN % shopNeon.length]; shopN++;
    b.at(px, 0, pz, ry);
    const frame = col(sc), fw = 0.1;
    const wx = -1.2, ww = 2.7, wy = 0.35, wh = 1.35;
    b.quad("windows", ww, wh, wx, wy + wh / 2, 0.012, col(0xffffff), wins.cells[winCell]);
    b.box("lacquer", ww + 0.2, fw, 0.1, wx, wy + wh, 0.05, frame, false); b.box("lacquer", ww + 0.2, fw, 0.1, wx, wy - fw, 0.05, frame, false);
    b.box("lacquer", fw, wh, 0.1, wx - ww / 2 - fw / 2, wy, 0.05, frame, false); b.box("lacquer", fw, wh, 0.1, wx + ww / 2 + fw / 2, wy, 0.05, frame, false);
    b.box("lacquer", ww + 0.3, 0.25, 0.14, wx, 0, 0.07, col(0xfffaf4), false);
    b.box("glow", ww + 0.3, 0.025, 0.02, wx, 0.26, 0.145, col(nc, 2), false);
    // entrance
    const dx = 1.75;
    b.box("lacquer", 1.2, 2.0, 0.1, dx, 0, 0.05, frame, false);
    b.box("glow", 0.95, 1.85, 0.02, dx, 0.05, 0.105, col(new THREE.Color(sc).lerp(new THREE.Color(0xfff4e0), 0.7).getHex(), 1.25), false);
    b.box("lacquer", 0.04, 1.85, 0.03, dx, 0.05, 0.12, frame, false);
    b.box("lacquer", 0.95, 0.04, 0.03, dx, 1.2, 0.12, frame, false);
    b.box("metal", 0.03, 0.5, 0.04, dx + 0.32, 0.8, 0.13, gold, false);
    b.box("glow", 0.5, 0.07, 0.02, dx, 2.08, 0.1, col(nc, 2.2), false);
    // awning (slanted striped quad) + valance
    const g = new THREE.PlaneGeometry(5.6, 0.62);
    const uv = g.attributes.uv as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 5.6 / 0.45, uv.getY(k));
    g.rotateX(-(Math.PI / 2 - 0.55)); g.translate(0, 1.99, 0.365); // top edge on the wall (y 2.15), bottom edge out front (y 1.83)
    b.add("awning", g, col(sc, 1.0), false);
    const v = new THREE.PlaneGeometry(5.6, 0.16); const uv2 = v.attributes.uv as THREE.BufferAttribute; for (let k = 0; k < uv2.count; k++) uv2.setXY(k, uv2.getX(k) * 5.6 / 0.45, uv2.getY(k));
    v.translate(0, 1.76, 0.64); b.add("awning", v, col(sc, 1.0), false);
    b.box("glow", 5.6, 0.025, 0.02, 0, 1.66, 0.65, col(nc, 1.6), false);
    // fascia sign
    b.box("paint", 2.7, 0.76, 0.06, 0, 2.2, 0.03, col(0x1a0f33), false);
    b.quad("signs", 2.4, 0.6, 0, 2.58, 0.065, col(0xffffff, 1.6), signs.cells[signCell]);
    b.reset();
  }
  const northX = [-18, -11, -4, 3, 10], southX = [-18, -11, -4, 3, 10, 17], sideZ = [-12, -5, 2, 9], eastZ = [-4, 3, 10];
  const northS = [1, 2, 0, 3, 14], southS = [4, 12, 13, 2, 1, 9];
  northX.forEach((x, k) => shop(x, -hz, 0, northS[k], k % 4));
  southX.forEach((x, k) => shop(x, hz, Math.PI, southS[k], (k + 1) % 4));
  sideZ.forEach((z, k) => shop(-hx, z, Math.PI / 2, [3, 0, 14, 13][k], (k + 2) % 4));
  eastZ.forEach((z, k) => shop(hx, z, -Math.PI / 2, [12, 1, 4][k], (k + 3) % 4));

  // ---- ceiling, hanging light panels, floor light pools ----
  b.reset();
  b.tiled("ceiling", W, D, W / 2.4, D / 2.4, 0, H, 0, [1, 1, 1], 0, Math.PI / 2);
  const poolCols = [col(0xfff0e0, 0.5), col(0xffd8ec, 0.5), col(0xd8f6ff, 0.5)];
  let pi = 0;
  for (const pz of [-11, -3.5, 3.5, 11]) for (let px = -18; px <= 18; px += 6) {
    b.box("paint", 3.0, 0.08, 0.55, px, 2.6, pz, white, false);
    b.box("glow", 2.86, 0.02, 0.42, px, 2.59, pz, col(pi % 5 === 0 ? 0xffd9ee : 0xfff6e6, 1.6), false);
    for (const [ox, oz] of [[-1.3, -0.2], [1.3, -0.2], [-1.3, 0.2], [1.3, 0.2]]) b.box("metal", 0.015, 0.32, 0.015, px + ox, 2.68, pz + oz, white, false);
    b.tiled("pools", 5.0, 2.4, 1, 1, px, 0.011, pz, poolCols[pi % 3], 0, -Math.PI / 2);
    pi++;
  }
  // structural beams with neon
  for (const bz of [-7.0, 0, 7.0]) { b.box("paint", W - 0.5, 0.16, 0.3, 0, 2.84, bz, col(0xfff0fa), false); b.box("glow", W - 0.8, 0.02, 0.05, 0, 2.83, bz, col(coveCol[(bz + 7) / 7 | 0], 1.5), false); }

  // ---- floor zones (collision-free, purely visual) ----
  const floorMat = track(new THREE.MeshPhysicalMaterial({
    map: floorT.map, roughnessMap: floorT.roughnessMap, bumpMap: floorT.bumpMap, bumpScale: 1.2, roughness: 1.7, metalness: 0.0, specularIntensity: 0.55,
    clearcoat: 0.0, envMapIntensity: 0.7,
  }));
  const zones: { x0: number; x1: number; z0: number; z1: number; c: number }[] = [
    { x0: -22, x1: -8, z0: -16, z1: 0, c: 0xff9cc8 }, { x0: -22, x1: -8, z0: 0, z1: 16, c: 0xb9a0ff },
    { x0: -8, x1: 8, z0: -16, z1: 16, c: 0x8ee8c6 },
    { x0: 8, x1: 22, z0: -16, z1: 0, c: 0xffd96a }, { x0: 8, x1: 22, z0: 0, z1: 16, c: 0x8ccfff },
  ];
  const floorGroup = new THREE.Group(); floorGroup.name = "floor";
  for (const z of zones) {
    const w = z.x1 - z.x0, d = z.z1 - z.z0;
    const g = track(new THREE.PlaneGeometry(w, d)); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w / 2 + z.x0 / 2, uv.getY(k) * d / 2 + z.z0 / 2);
    const m = new THREE.Mesh(g, floorMat);
    m.position.set((z.x0 + z.x1) / 2, 0, (z.z0 + z.z1) / 2); m.receiveShadow = true;
    // colour per zone via vertex colours on a per-zone geometry
    const cc = col(z.c); const arr = new Float32Array(g.attributes.position.count * 3); for (let k = 0; k < arr.length; k += 3) { arr[k] = cc[0]; arr[k + 1] = cc[1]; arr[k + 2] = cc[2]; }
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    floorGroup.add(m);
  }
  floorMat.vertexColors = true;
  group.add(floorGroup);
  // inlay strips between zones + medallions at the aisle crossings
  b.reset();
  const inlay = col(0xffe08a, 1.0);
  b.box("metal", 0.14, 0.012, D, -8, 0, 0, inlay, false); b.box("metal", 0.14, 0.012, D, 8, 0, 0, inlay, false);
  b.box("metal", 14, 0.012, 0.14, -15, 0, 0, inlay, false); b.box("metal", 14, 0.012, 0.14, 15, 0, 0, inlay, false);
  for (const [mx, mz] of [[-0.25, -3.5], [-0.25, 3.5], [-0.25, -11], [-0.25, 11]]) b.tiled("medallion", 2.6, 2.6, 1, 1, mx, 0.014, mz, [1, 1, 1], 0, -Math.PI / 2);

  // ---- jail ----
  b.reset(); b.owner = -1;
  const J = { x0: jx - 3, x1: jx + 3, z0: jz - 3, z1: jz + 3 };
  jailBoxes.forEach(({ box: w, idx }) => { b.owner = idx; b.box("paint", w.w, w.h, w.d, w.x, 0, w.z, col(0xfff0fa)); });
  b.owner = -1;
  const eps = 0.004;
  // outside faces
  b.tiled("jailOut", 6.4, H, 1.6, 1, jx, H / 2, jz - 3 - 0.2 - eps, [1, 1, 1], Math.PI);        // north outer
  b.tiled("jailOut", 6, H, 1.5, 1, J.x0 - 0.2 - eps, H / 2, jz, [1, 1, 1], -Math.PI / 2);          // west outer
  b.tiled("jailOut", 6, H, 1.5, 1, J.x1 + 0.2 + eps, H / 2, jz, [1, 1, 1], Math.PI / 2);           // east outer
  for (const sx of [jx - 2, jx + 2]) b.tiled("jailOut", 2, H, 0.5, 1, sx, H / 2, J.z1 + 0.2 + eps, [1, 1, 1], 0); // south outer segments
  // inside faces
  b.tiled("jailIn", 5.6, H, 1.4, 1, jx, H / 2, J.z0 + 0.2 + eps, [1, 1, 1], 0);
  b.tiled("jailIn", 5.6, H, 1.4, 1, J.x0 + 0.2 + eps, H / 2, jz, [1, 1, 1], Math.PI / 2);
  b.tiled("jailIn", 5.6, H, 1.4, 1, J.x1 - 0.2 - eps, H / 2, jz, [1, 1, 1], -Math.PI / 2);
  for (const sx of [jx - 2, jx + 2]) b.tiled("jailIn", 2, H, 0.5, 1, sx, H / 2, J.z1 - 0.2 - eps, [1, 1, 1], Math.PI);
  // floor, ceiling, lamp
  b.tiled("jailFloor", 5.6, 5.6, 2.8, 2.8, jx, 0.008, jz, [1, 1, 1], 0, -Math.PI / 2);
  b.box("paint", 5.6, 0.04, 5.6, jx, 2.96, jz, col(0x9a6fb8), false);
  b.cyl("metal", 0.012, 0.012, 0.4, jx, 2.56, jz, white, 6, false);
  b.blob("glow", 0.15, jx, 2.47, jz, col(0xffb066, 2.4), false);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.283; b.box("metal", 0.012, 0.3, 0.012, jx + Math.cos(a) * 0.21, 2.33, jz + Math.sin(a) * 0.21, white, false); }
  // barred window + posters inside (thin)
  for (const [wx, wz, ry] of [[J.x0 + 0.2 + 0.02, jz, Math.PI / 2], [J.x1 - 0.2 - 0.02, jz, -Math.PI / 2]] as [number, number, number][]) {
    b.at(wx, 0, wz, ry);
    b.box("paint", 1.5, 1.0, 0.04, 0, 1.3, 0, col(0x0d0a1f), false);
    b.box("glow", 1.38, 0.88, 0.01, 0, 1.36, 0.025, col(0xff9a4d, 0.9), false);
    for (let k = 0; k < 7; k++) b.box("metal", 0.04, 0.96, 0.05, -0.63 + k * 0.21, 1.32, 0.05, col(0x8a8aa0), false);
    b.reset();
  }
  // door: lintel above the 2 m gap, glowing frame, sign, hazard threshold
  b.owner = -1;
  b.box("paint", 2.0, 0.7, 0.4, jx, 2.3, J.z1, col(0xff6a3d), false);
  b.box("glow", 2.0, 0.05, 0.42, jx, 2.27, J.z1, col(NEON.red, 2.6), false);
  b.box("glow", 0.04, 2.3, 0.42, jx - 1.0, 0, J.z1, col(0xff6a3d, 1.6), false); b.box("glow", 0.04, 2.3, 0.42, jx + 1.0, 0, J.z1, col(0xff6a3d, 1.6), false);
  b.quad("signs", 1.8, 0.45, jx, 2.65, J.z1 + 0.205, col(0xffffff, 1.7), signs.cells[6]);
  b.quad("signs", 1.8, 0.45, jx, 2.65, J.z1 - 0.205, col(0xffffff, 1.7), signs.cells[6], false, Math.PI);
  b.box("glow", 2.0, 0.01, 0.4, jx, 0.004, J.z1, col(0xffd400, 1.1), false);
  for (let k = 0; k < 8; k++) b.box("paint", 0.12, 0.012, 0.4, jx - 0.9 + k * 0.25, 0.006, J.z1, col(0x1a1228), false, 0.5);
  b.reset();

  // ---- build merged meshes ----
  b.build(materials, flags, group);

  // instanced stock
  const mkInst = (list: Inst[], geo: THREE.BufferGeometry, mat: THREE.Material) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, k) => { im.setMatrixAt(k, it.m); im.setColorAt(k, it.c); });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; // small items: shadow acne > value, AO covers contact
    im.name = "stock";
    group.add(im);
  };
  const boxG = track(new THREE.BoxGeometry(1, 1, 1)); boxG.translate(0, 0, 0);
  const cylG = track(new THREE.CylinderGeometry(1, 1, 1, 10)); const ballG = track(new THREE.IcosahedronGeometry(1, 1));
  const stockMat = std({ roughness: 0.4, envMapIntensity: 1.2 });
  mkInst(instBox, boxG, stockMat); mkInst(instCyl, cylG, stockMat); mkInst(instBall, ballG, stockMat);

  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
  group.updateMatrixWorld(true);

  const ownerBounds = b.ownerBounds;
  return {
    group,
    verifyFootprints() {
      return boxes.map((bx, index) => {
        const ob = ownerBounds.get(index);
        const meshW = ob ? ob.maxX - ob.minX : 0, meshD = ob ? ob.maxZ - ob.minZ : 0;
        const dev = ob ? Math.max(Math.abs(ob.minX - (bx.x - bx.w / 2)), Math.abs(ob.maxX - (bx.x + bx.w / 2)), Math.abs(ob.minZ - (bx.z - bx.d / 2)), Math.abs(ob.maxZ - (bx.z + bx.d / 2))) : Infinity;
        return { index, kind: index < 4 ? "wall" : kindOfIdx.get(index) ?? (bx.w === 1.2 ? "pillar" : "jail"), box: { x: bx.x, z: bx.z, w: bx.w, d: bx.d }, meshW, meshD, maxDev: dev };
      });
    },
    dispose() {
      group.traverse((o) => {
        const m = o as THREE.InstancedMesh;
        if ((m as THREE.Mesh).isMesh) m.geometry.dispose();
        if (m.isInstancedMesh) m.dispose(); // instance matrix/colour buffers
      });
      disposables.forEach((d) => d.dispose());
      disposables.length = 0;
      group.clear();
    },
  };
}
