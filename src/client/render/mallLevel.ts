import * as THREE from "three";
import { floorY, type Connector, type ElevatorDef, type EscalatorDef, type FloorId, type LevelData, type Rect, type StairDef, type Zone } from "../../shared/level/types";
import { ARCHETYPE_LOOK, archetypeFor } from "../../shared/level/mall.dressing";
import { GeoBin, rgb, type RGB } from "./geoBin";
import { createMallMaterials, type MallMaterials } from "./mallMaterials";
import { buildInterior, buildSignAtlas, deriveShops, type Shop } from "./mallShops";

export const CEIL_H = 4.15;
const SLAB_T = 0.5;
export interface CabView { id: string; floorF: number; doors: "open" | "closed" | "moving" }
export interface ItemView { id: string; kind: string; floor: FloorId; x: number; z: number; loose: boolean; colour: number }

interface R4 { x0: number; x1: number; z0: number; z1: number }
const toR4 = (r: Rect): R4 => ({ x0: r.x - r.w / 2, x1: r.x + r.w / 2, z0: r.z - r.d / 2, z1: r.z + r.d / 2 });
const touch = (a: R4, b: R4) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const union = (a: R4, b: R4): R4 => ({ x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) });
function mergeRects(rs: R4[]): R4[] {
  const out = rs.map((r) => ({ ...r }));
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < out.length && !changed; i++) for (let j = i + 1; j < out.length; j++) if (touch(out[i], out[j])) { out[i] = union(out[i], out[j]); out.splice(j, 1); changed = true; break; }
  }
  return out;
}
function subtract(r: R4, holes: R4[]): R4[] {
  let pieces = [r];
  for (const h of holes) {
    const next: R4[] = [];
    for (const p of pieces) {
      if (!touch(p, h)) { next.push(p); continue; }
      if (h.z0 > p.z0) next.push({ x0: p.x0, x1: p.x1, z0: p.z0, z1: h.z0 });
      if (h.z1 < p.z1) next.push({ x0: p.x0, x1: p.x1, z0: h.z1, z1: p.z1 });
      const zz0 = Math.max(p.z0, h.z0), zz1 = Math.min(p.z1, h.z1);
      if (h.x0 > p.x0) next.push({ x0: p.x0, x1: h.x0, z0: zz0, z1: zz1 });
      if (h.x1 < p.x1) next.push({ x0: h.x1, x1: p.x1, z0: zz0, z1: zz1 });
    }
    pieces = next;
  }
  return pieces.filter((p) => p.x1 - p.x0 > 0.05 && p.z1 - p.z0 > 0.05);
}

function slabGeometry(b: R4, holes: R4[], ceiling: boolean, depth: number): THREE.BufferGeometry {
  // slab: shape (x,-z) extruded then rotated up; ceiling: shape (x,z) flat, facing down
  const sg = ceiling ? 1 : -1;
  const shape = new THREE.Shape([new THREE.Vector2(b.x0, sg * b.z0), new THREE.Vector2(b.x1, sg * b.z0), new THREE.Vector2(b.x1, sg * b.z1), new THREE.Vector2(b.x0, sg * b.z1)]);
  for (const h of holes) shape.holes.push(new THREE.Path([new THREE.Vector2(h.x0, sg * h.z0), new THREE.Vector2(h.x1, sg * h.z0), new THREE.Vector2(h.x1, sg * h.z1), new THREE.Vector2(h.x0, sg * h.z1)]));
  const g = ceiling ? new THREE.ShapeGeometry(shape) : new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(ceiling ? Math.PI / 2 : -Math.PI / 2);
  const n = g.attributes.position.count;
  g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  g.computeBoundingSphere();
  return g;
}

export interface LevelWorld {
  group: THREE.Group;
  setVisibleFloors(f: FloorId[]): void;
  setViewer(x: number, y: number, z: number): void;
  update(dt: number): void;
  setCabs(c: CabView[]): void;
  setGates(open: string[]): void;
  setItems(items: ItemView[]): void;
  /** tint colour + ambient scale for the zone the viewer stands in */
  zoneInfoAt(floor: FloorId, x: number, z: number): { tint: number; ambient: number };
  stats(): { floors: number; interiors: number };
  dispose(): void;
}

interface FloorNode { floor: FloorId; group: THREE.Group; interiors: THREE.Group; lights: THREE.Vector3[]; shops: { shop: Shop; built: THREE.Group | null }[] }
interface CabNode { def: ElevatorDef; group: THREE.Group; doors: THREE.Mesh[]; open: number; target: number; hall: Map<FloorId, { leaves: THREE.Mesh[]; open: number }>; at: number }

export async function buildMallLevel(level: LevelData, maxAniso: number): Promise<LevelWorld> {
  const mats: MallMaterials = createMallMaterials(maxAniso);
  const root = new THREE.Group(); root.name = "mall";
  const floors = [...level.activeFloors].sort();
  const top = Math.max(...floors) as FloorId;
  const B = toR4(level.bounds);
  const shops = deriveShops(level);
  const atlas = await buildSignAtlas(shops);
  await mats.ready;
  mats.sign.map = atlas.texture; mats.sign.color.setRGB(1.5, 1.5, 1.5); mats.sign.needsUpdate = true;

  const matMap: Record<string, THREE.Material> = {
    wall: mats.pbr.wall, concrete: mats.pbr.concrete, metal: mats.pbr.metal, ceiling: mats.pbr.ceiling, marble: mats.pbr.marble,
    prop: mats.prop, glow: mats.glow, glass: mats.glass, glassRail: mats.glassRail,
    ov_wood: mats.overlay.wood, ov_carpet: mats.overlay.carpet, ov_terrazzo: mats.overlay.terrazzo, ov_marble: mats.overlay.marble, ov_concrete: mats.overlay.concrete,
  };

  // ---------------------------------------------------------------- holes per floor
  const slabHoles = new Map<FloorId, R4[]>(), openings: [FloorId, R4][] = [];
  for (const f of floors) slabHoles.set(f, level.voids.filter((v) => v.floors.includes(f)).map((v) => toR4(v.rect)));
  const addOpening = (f: FloorId, r: R4) => { if (floors.includes(f)) openings.push([f, r]); };
  for (const c of level.connectors) {
    if (c.kind === "elevator") {
      const sh = toR4(c.shaft);
      const fl = [...c.floors].sort();
      for (const f of fl.slice(1)) addOpening(f, sh);
    } else {
      const a = c.kind === "stairs" ? c.a : c.from, b = c.kind === "stairs" ? c.b : c.to;
      const pad = c.kind === "stairs" ? c.width / 2 + 0.4 : 1.1;
      const r: R4 = { x0: Math.min(a.x, b.x) - pad, x1: Math.max(a.x, b.x) + pad, z0: Math.min(a.z, b.z) - pad, z1: Math.max(a.z, b.z) + pad };
      addOpening(Math.max(a.floor, b.floor) as FloorId, r);
    }
  }
  for (const f of floors) {
    const voids = slabHoles.get(f) ?? [];
    const mine = openings.filter(([ff, r]) => ff === f && !voids.some((v) => touch(v, r))).map(([, r]) => r);
    slabHoles.set(f, mergeRects([...voids, ...mine]));
  }
  const ceilHoles = (f: FloorId) => (floors.includes((f + 1) as FloorId) ? slabHoles.get((f + 1) as FloorId)! : level.voids.filter((v) => v.floors.includes(f)).map((v) => toR4(v.rect)));

  // ---------------------------------------------------------------- floors
  const nodes = new Map<FloorId, FloorNode>();
  const quad = (x: number, z: number) => (x < 0 ? 0 : 1) + (z < 0 ? 0 : 2);
  const spotsByFloor = (f: FloorId) => level.spots.filter((s) => s.floor === f);
  const zoneAt = (f: FloorId, x: number, z: number): Zone | undefined => level.zones.find((zz) => zz.floor === f && Math.abs(x - zz.rect.x) <= zz.rect.w / 2 && Math.abs(z - zz.rect.z) <= zz.rect.d / 2);
  const shopOf = new Map(shops.map((s) => [s.zoneId, s]));
  const tintFor = (z?: Zone) => { const s = z && shopOf.get(z.id); return s ? ARCHETYPE_LOOK[s.archetype].tint : 0xfff6ea; };

  for (const f of floors) {
    const y0 = floorY(f);
    const fg = new THREE.Group(); fg.name = `floor${f}`;
    const bins: GeoBin[] = [new GeoBin(), new GeoBin(), new GeoBin(), new GeoBin()];
    const wallC: RGB = rgb(0xf0ebe2), trimC = rgb(0x2b2e33), steelC = rgb(0xaab0b8);
    const holes = slabHoles.get(f)!;

    // slab + ceiling
    const slab = new THREE.Mesh(slabGeometry(B, holes, false, SLAB_T), [mats.pbr.marble, mats.pbr.concrete]);
    slab.position.y = y0 - SLAB_T; slab.castShadow = true; slab.receiveShadow = true; slab.name = "slab";
    fg.add(slab);
    const ceil = new THREE.Mesh(slabGeometry(B, ceilHoles(f).map((h) => ({ ...h })), true, 0), mats.pbr.ceiling);
    ceil.position.y = y0 + CEIL_H; ceil.receiveShadow = false; ceil.name = "ceiling";
    fg.add(ceil);

    // zone floor finishes (minus holes)
    for (const z of level.zones.filter((zz) => zz.floor === f)) {
      const shop = shopOf.get(z.id);
      const kind = shop ? ARCHETYPE_LOOK[shop.archetype].floor
        : z.kind === "plaza" || z.kind === "lobby" || z.kind === "restroom" ? "terrazzo" : z.kind === "foodCourt" ? "wood" : z.kind === "lounge" ? "carpet" : z.kind === "jail" || z.kind === "boh" ? "concrete" : null;
      const k = z.kind === "jail" ? "concrete" : z.kind === "lounge" ? "carpet" : kind;
      if (!k) continue;
      for (const p of subtract(toR4(z.rect), holes)) {
        const cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2;
        bins[quad(cx, cz)].flat(`ov_${k}`, cx, cz, p.x1 - p.x0, p.z1 - p.z0, y0 + 0.008, rgb(z.kind === "jail" ? 0x8c8c90 : 0xffffff), 1);
      }
    }

    // solids
    const sfCols = new Map<string, number>();
    for (const sh of shops) sfCols.set(sh.zoneId, ARCHETYPE_LOOK[sh.archetype].accent);
    for (const s of level.solids.filter((q) => q.floor === f)) {
      const bin = bins[quad(s.x, s.z)], x0 = s.x - s.w / 2, x1 = s.x + s.w / 2, z0 = s.z - s.d / 2, z1 = s.z + s.d / 2;
      const along = s.w >= s.d;
      switch (s.kind) {
        case "wall": bin.box("wall", x0, y0, z0, x1, y0 + s.h, z1, wallC, 0b111111); bin.box("metal", x0 - (along ? 0 : 0.01), y0, z0 - (along ? 0.01 : 0), x1 + (along ? 0 : 0.01), y0 + 0.12, z1 + (along ? 0.01 : 0), trimC, 0b111111); break;
        case "pillar": bin.box("marble", x0, y0, z0, x1, y0 + Math.min(s.h, CEIL_H), z1, rgb(0xf4f0e8), 0b111100); bin.box("metal", x0 - 0.03, y0, z0 - 0.03, x1 + 0.03, y0 + 0.15, z1 + 0.03, steelC, 0b111111); break;
        case "shelf": bin.box("prop", x0, y0, z0, x1, y0 + s.h, z1, rgb(0xdfe3e6), 0b111111); for (let r = 0; r < 4; r++) bin.box("prop", x0 + 0.04, y0 + 0.2 + r * (s.h - 0.3) / 4, z0 + 0.04, x1 - 0.04, y0 + 0.2 + r * (s.h - 0.3) / 4 + 0.32, z1 - 0.04, rgb([0xc8553d, 0x3d6fb5, 0xe0b04a, 0x5e9c6b][r % 4]), 0b111111); break;
        case "counter": bin.box("prop", x0, y0, z0, x1, y0 + s.h * 0.92, z1, rgb(0xe9e4da), 0b111111); bin.box("prop", x0 - 0.03, y0 + s.h * 0.92, z0 - 0.03, x1 + 0.03, y0 + s.h, z1 + 0.03, rgb(0x20242a), 0b111111); break;
        case "balustrade": {
          bin.box("glassRail", x0 + (along ? 0 : s.w * 0.35), y0 + 0.05, z0 + (along ? s.d * 0.35 : 0), x1 - (along ? 0 : s.w * 0.35), y0 + 1.05, z1 - (along ? s.d * 0.35 : 0), [1, 1, 1], 0b111111);
          bin.box("metal", x0, y0 + 1.05, z0, x1, y0 + 1.13, z1, steelC, 0b111111);
          bin.box("metal", x0, y0, z0, x1, y0 + 0.07, z1, steelC, 0b111111);
          const n = Math.max(2, Math.round((along ? s.w : s.d) / 2));
          for (let i = 0; i <= n; i++) { const px = along ? x0 + (s.w * i) / n : s.x, pz = along ? s.z : z0 + (s.d * i) / n; bin.box("metal", px - 0.03, y0, pz - 0.03, px + 0.03, y0 + 1.1, pz + 0.03, steelC, 0b111111); }
          break;
        }
        case "glass": bin.box("glass", x0, y0 + 0.1, z0, x1, y0 + s.h, z1, [1, 1, 1], 0b111111); bin.box("metal", x0 - 0.01, y0, z0 - 0.01, x1 + 0.01, y0 + 0.1, z1 + 0.01, steelC, 0b111111); bin.box("metal", x0 - 0.01, y0 + s.h - 0.06, z0 - 0.01, x1 + 0.01, y0 + s.h, z1 + 0.01, steelC, 0b111111); break;
        case "shopfront": {
          const nz = shops.find((q) => q.zone.floor === f && Math.abs(s.x - q.zone.rect.x) <= q.zone.rect.w / 2 + 0.5 && Math.abs(s.z - q.zone.rect.z) <= q.zone.rect.d / 2 + 0.5);
          const acc = rgb(nz ? sfCols.get(nz.zoneId) ?? 0x555a62 : 0x555a62);
          const headY = Math.min(s.h - 0.9, 3.0);
          if (s.blocksLOS) bin.box("wall", x0, y0, z0, x1, y0 + s.h, z1, wallC, 0b111111);
          else { bin.box("glass", x0, y0 + 0.5, z0, x1, y0 + headY, z1, [1, 1, 1], 0b111111); bin.box("wall", x0, y0, z0, x1, y0 + 0.5, z1, wallC, 0b111111); bin.box("wall", x0, y0 + headY, z0, x1, y0 + s.h, z1, wallC, 0b111111); }
          const t = 0.06, px = (a: number) => a;
          // header trim in the shop accent colour + dark pilasters at both ends
          bin.box("prop", x0 - (along ? 0 : t), y0 + 2.9, z0 - (along ? t : 0), x1 + (along ? 0 : t), y0 + 3.0, z1 + (along ? t : 0), acc, 0b111111);
          if (along) { for (const e of [x0, x1]) bin.box("metal", px(e) - 0.08, y0, z0 - 0.06, px(e) + 0.08, y0 + s.h, z1 + 0.06, trimC, 0b111111); }
          else for (const e of [z0, z1]) bin.box("metal", x0 - 0.06, y0, e - 0.08, x1 + 0.06, y0 + s.h, e + 0.08, trimC, 0b111111);
          break;
        }
      }
    }

    // ceiling light panels on a grid (HDR emissive) + candidate positions for the few real lights
    const lights: THREE.Vector3[] = [];
    const ch = ceilHoles(f);
    const cy = y0 + CEIL_H - 0.012;
    for (let px = B.x0 + 6; px < B.x1; px += 6) for (let pz = B.z0 + 4; pz < B.z1; pz += 6) {
      if (ch.some((h) => px > h.x0 - 0.8 && px < h.x1 + 0.8 && pz > h.z0 - 0.5 && pz < h.z1 + 0.5)) continue;
      const z = zoneAt(f, px, pz);
      bins[quad(px, pz)].flat("glow", px, pz, 2.8, 0.45, cy, rgb(tintFor(z), 2.4), -1);
      lights.push(new THREE.Vector3(px, y0 + CEIL_H - 0.5, pz));
    }

    // signs
    const signBin = new GeoBin();
    shops.filter((s) => s.zone.floor === f).forEach((s) => {
      const idx = shops.indexOf(s), fr = s.frontage;
      const nx = -Math.sin(fr.yaw), nz = -Math.cos(fr.yaw);
      const sw = s.sign.w, sh = s.sign.h, sy0 = Math.min(3.15, CEIL_H - sh - 0.15);
      signBin.panel("sign", fr.x + nx * 0.23, fr.z + nz * 0.23, fr.yaw, sw, y0 + sy0, y0 + sy0 + sh, [1, 1, 1], atlas.uv(idx));
      // header beam over the door gaps so the sign never floats
      const horiz = s.edge === "N" || s.edge === "S";
      bins[quad(fr.x, fr.z)].box("wall", fr.x - (horiz ? fr.w / 2 : 0.21), y0 + 3.0, fr.z - (horiz ? 0.21 : fr.w / 2), fr.x + (horiz ? fr.w / 2 : 0.21), y0 + CEIL_H - 0.02, fr.z + (horiz ? 0.21 : fr.w / 2), rgb(0xf0ebe2), 0b111111);
    });

    const meshOpts = { cast: (k: string) => k === "marble", receive: (k: string) => k !== "glow", name: `f${f}` };
    bins.forEach((b) => b.build(matMap, fg, meshOpts));
    signBin.build({ sign: mats.sign }, fg, { receive: () => false, name: `f${f}sign` });

    const interiors = new THREE.Group(); interiors.name = `interiors${f}`; interiors.position.y = y0;
    fg.add(interiors);
    root.add(fg);
    nodes.set(f, { floor: f, group: fg, interiors, lights, shops: shops.filter((s) => s.zone.floor === f).map((shop) => ({ shop, built: null })) });
    void spotsByFloor;
  }

  // ---------------------------------------------------------------- gates (shutters)
  const gateMeshes = new Map<string, THREE.Mesh>();
  for (const g of level.gates) {
    if (g.kind === "elevatorDoor") continue;
    const bin = new GeoBin(); const r = toR4(g.rect), y0 = floorY(g.floor);
    bin.box("prop", r.x0, y0, r.z0, r.x1, y0 + g.h, r.z1, rgb(0x9aa0a8), 0b111111);
    for (let i = 1; i < 8; i++) bin.box("prop", r.x0 - 0.01, y0 + (g.h * i) / 8, r.z0 - 0.01, r.x1 + 0.01, y0 + (g.h * i) / 8 + 0.04, r.z1 + 0.01, rgb(0x3a3d42), 0b111111);
    const holder = new THREE.Group();
    const m = bin.build(matMap, holder, { name: `gate:${g.id}` });
    m.forEach((mm) => (mm.userData.gate = g.id));
    const node = nodes.get(g.floor)?.group; if (!node) continue;
    node.add(holder); gateMeshes.set(g.id, holder as unknown as THREE.Mesh);
  }

  // ---------------------------------------------------------------- connectors
  const connGroups: { floors: FloorId[]; group: THREE.Group }[] = [];
  const cabs = new Map<string, CabNode>();
  for (const c of level.connectors) {
    if (c.kind === "elevator") { const node = buildElevator(c, mats, matMap); cabs.set(c.id, node); root.add(node.group); connGroups.push({ floors: c.floors, group: node.group }); }
    else { const g = c.kind === "stairs" ? buildStairs(c, matMap) : buildEscalator(c, mats, matMap); root.add(g); connGroups.push({ floors: c.kind === "stairs" ? [c.a.floor, c.b.floor] : [c.from.floor, c.to.floor], group: g }); }
  }

  // ---------------------------------------------------------------- realtime light pool (few real lights, nearest panels)
  const pool: THREE.PointLight[] = [];
  for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xfff0dc, 4, 9, 2); l.castShadow = false; pool.push(l); root.add(l); }
  const itemGroup = new THREE.Group(); root.add(itemGroup);
  const itemMeshes = new Map<string, THREE.Mesh>();
  const itemGeo = { ball: new THREE.SphereGeometry(0.2, 14, 10), crate: new THREE.BoxGeometry(0.5, 0.4, 0.5), jailKey: new THREE.BoxGeometry(0.2, 0.05, 0.1) } as Record<string, THREE.BufferGeometry>;

  let visible: FloorId[] = floors.slice(0, 1);
  let viewer = new THREE.Vector3(0, 0, 0), viewerFloor: FloorId = visible[0];
  let lightT = 0, interiorT = 0, beltV = 0;
  const applyVisible = () => {
    for (const [f, n] of nodes) n.group.visible = visible.includes(f);
    for (const cg of connGroups) cg.group.visible = cg.floors.some((f) => visible.includes(f));
    itemGroup.visible = true;
  };
  applyVisible();

  const interiorMat = (): Record<string, THREE.Material> => matMap;
  const refreshInteriors = () => {
    for (const f of visible) {
      const n = nodes.get(f); if (!n) continue;
      for (const e of n.shops) {
        const r = e.shop.zone.rect, d = Math.hypot(viewer.x - r.x, viewer.z - r.z);
        const near = f === viewerFloor && d < 34;
        if (near && !e.built) {
          const bin = new GeoBin(); buildInterior(e.shop, level, bin);
          const holder = new THREE.Group(); bin.build(interiorMat(), holder, { name: `int:${e.shop.shopId}`, receive: (k) => k !== "glow" });
          n.interiors.add(holder); e.built = holder;
        }
        if (e.built) e.built.visible = f === viewerFloor ? d < 44 : d < 30;
      }
    }
  };
  const refreshLights = () => {
    const n = nodes.get(viewerFloor); if (!n) return;
    const cand = n.lights.map((p) => ({ p, d: (p.x - viewer.x) ** 2 + (p.z - viewer.z) ** 2 })).sort((a, b) => a.d - b.d).slice(0, pool.length);
    pool.forEach((l, i) => { const c = cand[i]; if (c) { l.position.copy(c.p); l.visible = true; } else l.visible = false; });
  };

  return {
    group: root,
    setVisibleFloors(f) { visible = f.filter((x) => nodes.has(x)); if (!visible.length) visible = [floors[0]]; applyVisible(); lightT = 99; interiorT = 99; },
    setViewer(x, y, z) {
      viewer.set(x, y, z);
      let best = floors[0], bd = Infinity;
      for (const f of floors) { const d = Math.abs(floorY(f) + 1.6 - y); if (d < bd) { bd = d; best = f; } }
      viewerFloor = best;
    },
    update(dt) {
      beltV += dt * 0.65 / 0.8; mats.belt.map!.offset.y = -(beltV % 1);
      lightT += dt; interiorT += dt;
      if (lightT > 0.4) { lightT = 0; refreshLights(); }
      if (interiorT > 0.5) { interiorT = 0; refreshInteriors(); }
      for (const c of cabs.values()) animateCab(c, dt);
    },
    setCabs(list) {
      for (const v of list) {
        const c = cabs.get(v.id); if (!c) continue;
        c.at = v.floorF; c.target = v.doors === "open" ? 1 : 0;
        c.group.userData.floorF = v.floorF;
      }
    },
    setGates(open) { const o = new Set(open); for (const [id, g] of gateMeshes) g.visible = !o.has(id); },
    setItems(items) {
      const seen = new Set<string>();
      for (const it of items) {
        if (!it.loose) continue;
        seen.add(it.id);
        let m = itemMeshes.get(it.id);
        if (!m) { m = new THREE.Mesh(itemGeo[it.kind] ?? itemGeo.ball, new THREE.MeshStandardMaterial({ color: it.colour, roughness: 0.35, metalness: 0.05, emissive: it.colour, emissiveIntensity: 0.25 })); m.castShadow = true; itemGroup.add(m); itemMeshes.set(it.id, m); }
        m.position.set(it.x, floorY(it.floor) + 0.22, it.z);
        m.visible = visible.includes(it.floor);
      }
      for (const [id, m] of itemMeshes) if (!seen.has(id)) { itemGroup.remove(m); (m.material as THREE.Material).dispose(); itemMeshes.delete(id); }
    },
    zoneInfoAt(f, x, z) { const zn = zoneAt(f, x, z); return { tint: tintFor(zn), ambient: zn && shopOf.has(zn.id) ? 0.95 : 1.1 }; },
    stats() { return { floors: visible.length, interiors: [...nodes.values()].reduce((a, n) => a + n.shops.filter((s) => s.built).length, 0) }; },
    dispose() {
      root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
      Object.values(itemGeo).forEach((g) => g.dispose());
      atlas.texture.dispose(); mats.dispose();
    },
  };
}

// ====================================================================== connectors
function dirOf(a: { x: number; z: number; yaw: number }, b: { x: number; z: number }): { dx: number; dz: number; h: number } {
  let dx = b.x - a.x, dz = b.z - a.z, h = Math.hypot(dx, dz);
  if (h < 1) { dx = -Math.sin(a.yaw); dz = -Math.cos(a.yaw); h = 6; } else { dx /= h; dz /= h; }
  return { dx, dz, h };
}

function buildStairs(c: StairDef, matMap: Record<string, THREE.Material>): THREE.Group {
  const g = new THREE.Group(); g.name = `stairs:${c.id}`;
  const [A, Bn] = c.a.floor <= c.b.floor ? [c.a, c.b] : [c.b, c.a];
  const yA = floorY(A.floor), rise = floorY(Bn.floor) - yA;
  const { dx, dz, h } = dirOf(A, Bn);
  const yaw = Math.atan2(dx, dz);
  const n = Math.max(6, Math.round(rise / 0.17)), W = c.width;
  const bin = new GeoBin();
  const stone = rgb(0xe6e1d8), nose = rgb(0x2b2e33), rail = rgb(0xaab0b8);
  const stepH = rise / n, run = h / n;
  // local frame: v along the flight from the lower landing, u across
  const sx = (u: number, v: number) => A.x + dx * v + dz * u, sz = (u: number, v: number) => A.z + dz * v - dx * u;
  for (let i = 0; i < n; i++) {
    const v0 = i * run, yTop = yA + (i + 1) * stepH;
    pushRotBox(bin, "wall", sx(0, v0 + run / 2), sz(0, v0 + run / 2), W, run, yA, yTop, yaw, stone);
    pushRotBox(bin, "metal", sx(0, v0 + run - 0.02), sz(0, v0 + run - 0.02), W, 0.04, yTop - 0.03, yTop, yaw, nose);
  }
  for (const sgn of [-1, 1]) {
    const u = sgn * (W / 2 + 0.03);
    for (let i = 0; i < n; i += 2) {
      const v = i * run + run, yTop = yA + (i + 1) * stepH;
      pushRotBox(bin, "glassRail", sx(u, v), sz(u, v), 0.04, run * 2, yTop, yTop + 0.95, yaw, [1, 1, 1]);
      pushRotBox(bin, "metal", sx(u, v), sz(u, v), 0.07, run * 2.05, yTop + 0.93, yTop + 1.0, yaw, rail);
    }
  }
  bin.build(matMap, g, { name: `st:${c.id}` });
  return g;
}

/** Axis-rotated (about Y) box: footprint w x d centred at (cx,cz), y0..y1. Emitted as 6 free quads. */
function pushRotBox(bin: GeoBin, key: string, cx: number, cz: number, w: number, d: number, y0: number, y1: number, yaw: number, c: RGB) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const pt = (u: number, v: number): [number, number] => [cx + u * cs + v * sn, cz - u * sn + v * cs];
  const a = pt(-w / 2, -d / 2), b = pt(w / 2, -d / 2), cc = pt(w / 2, d / 2), dd = pt(-w / 2, d / 2);
  const V = (p: [number, number], y: number): [number, number, number] => [p[0], y, p[1]];
  const uv = (u: number, v: number): [number, number] => [u, v];
  bin.free(key, [V(dd, y1), V(cc, y1), V(b, y1), V(a, y1)], [uv(0, d), uv(w, d), uv(w, 0), uv(0, 0)], c);          // top (CCW from above)
  bin.free(key, [V(b, y0), V(a, y0), V(a, y1), V(b, y1)], [uv(0, 0), uv(w, 0), uv(w, y1 - y0), uv(0, y1 - y0)], c);  // -v side
  bin.free(key, [V(dd, y0), V(cc, y0), V(cc, y1), V(dd, y1)], [uv(0, 0), uv(w, 0), uv(w, y1 - y0), uv(0, y1 - y0)], c);
  bin.free(key, [V(cc, y0), V(b, y0), V(b, y1), V(cc, y1)], [uv(0, 0), uv(d, 0), uv(d, y1 - y0), uv(0, y1 - y0)], c);
  bin.free(key, [V(a, y0), V(dd, y0), V(dd, y1), V(a, y1)], [uv(0, 0), uv(d, 0), uv(d, y1 - y0), uv(0, y1 - y0)], c);
}

function buildEscalator(c: EscalatorDef, mats: MallMaterials, matMap: Record<string, THREE.Material>): THREE.Group {
  const g = new THREE.Group(); g.name = `esc:${c.id}`;
  const yA = floorY(c.from.floor), yB = floorY(c.to.floor), rise = yB - yA;
  const { dx, dz, h } = dirOf(c.from, c.to);
  const L = Math.hypot(h, rise);
  const holder = new THREE.Group();
  holder.position.set(c.from.x, yA, c.from.z);
  holder.rotation.order = "YXZ"; holder.rotation.y = Math.atan2(dx, dz); holder.rotation.x = -Math.atan2(rise, h);
  // belt (animated texture), truss, glass sides + handrails, in the incline-local frame (+z along the run)
  const belt = new THREE.Mesh(new THREE.PlaneGeometry(0.9, L), mats.belt);
  belt.rotation.x = -Math.PI / 2; belt.position.set(0, 0.05, L / 2);
  const uv = belt.geometry.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), (1 - uv.getY(i)) * L / 0.8);
  belt.receiveShadow = true;
  const bin = new GeoBin();
  const steel = rgb(0x9aa0a8), dark = rgb(0x1c1e22);
  bin.box("prop", -0.55, -0.75, 0, 0.55, 0.0, L, steel, 0b111111);               // truss body below the belt
  for (const sgn of [-1, 1]) {
    bin.box("glassRail", sgn * 0.55 - 0.02, 0.05, 0.1, sgn * 0.55 + 0.02, 0.95, L - 0.1, [1, 1, 1], 0b111111);
    bin.box("prop", sgn * 0.55 - 0.07, 0.95, 0, sgn * 0.55 + 0.07, 1.05, L, dark, 0b111111);
    bin.box("metal", sgn * 0.55 - 0.08, 0.0, 0, sgn * 0.55 + 0.08, 0.06, L, steel, 0b111111);
  }
  bin.build(matMap, holder, { name: `escbody:${c.id}` });
  holder.add(belt);
  g.add(holder);
  return g;
}

function buildElevator(c: ElevatorDef, mats: MallMaterials, matMap: Record<string, THREE.Material>): CabNode {
  const g = new THREE.Group(); g.name = `lift:${c.id}`;
  const s = c.shaft, panoramic = c.id === "EL-1" || c.id.toLowerCase().includes("pan");
  const nrm = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[c.doorSide] as [number, number];
  const tan = [Math.abs(nrm[1]), Math.abs(nrm[0])] as [number, number];
  const half = Math.abs(nrm[0]) * s.w / 2 + Math.abs(nrm[1]) * s.d / 2; // distance centre -> door plane
  const doorW = 1.5, doorH = 2.4, leafW = doorW / 2;
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xc4c9cf, roughness: 0.35, metalness: 0.85 });
  const mkLeaf = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(tan[0]) ? leafW : 0.06, doorH, Math.abs(tan[1]) ? leafW : 0.06), leafMat);
    m.position.set(x, y + doorH / 2, z); m.userData.base = [x, z]; parent.add(m); return m;
  };
  // cab
  const cab = new THREE.Group(); cab.name = "cab"; g.add(cab);
  cab.position.set(s.x, 0, s.z);
  const cb = new GeoBin();
  const w2 = s.w / 2 - 0.1, d2 = s.d / 2 - 0.1, steel = rgb(0xb6bbc2), dark = rgb(0x24262b);
  cb.box("metal", -w2, 0, -d2, w2, 0.08, d2, dark, 0b111111);
  cb.box("metal", -w2, 2.55, -d2, w2, 2.65, d2, steel, 0b111111);
  cb.box("glow", -w2 + 0.2, 2.5, -d2 + 0.2, w2 - 0.2, 2.55, d2 - 0.2, rgb(0xfff2dc, 3), 0b111111);
  const wallKey = panoramic ? "glassRail" : "metal", wc: RGB = panoramic ? [1, 1, 1] : steel;
  const T = 0.06;
  if (c.doorSide !== "N") cb.box(wallKey, -w2, 0.08, -d2, w2, 2.55, -d2 + T, wc, 0b111111);
  if (c.doorSide !== "S") cb.box(wallKey, -w2, 0.08, d2 - T, w2, 2.55, d2, wc, 0b111111);
  if (c.doorSide !== "W") cb.box(wallKey, -w2, 0.08, -d2, -w2 + T, 2.55, d2, wc, 0b111111);
  if (c.doorSide !== "E") cb.box(wallKey, w2 - T, 0.08, -d2, w2, 2.55, d2, wc, 0b111111);
  cb.build(matMap, cab, { name: `cab:${c.id}` });
  const cabDoors: THREE.Mesh[] = [];
  for (const k of [-1, 1]) cabDoors.push(mkLeaf(cab, nrm[0] * (half - 0.12) + tan[0] * k * leafW / 2, 0.08, nrm[1] * (half - 0.12) + tan[1] * k * leafW / 2));
  // hall doors per served floor
  const hall = new Map<FloorId, { leaves: THREE.Mesh[]; open: number }>();
  for (const f of c.floors) {
    const leaves: THREE.Mesh[] = [];
    for (const k of [-1, 1]) leaves.push(mkLeaf(g, s.x + nrm[0] * (half - 0.02) + tan[0] * k * leafW / 2, floorY(f), s.z + nrm[1] * (half - 0.02) + tan[1] * k * leafW / 2));
    hall.set(f, { leaves, open: 0 });
    // frame above the door
    const fb = new GeoBin(); const yy = floorY(f) + doorH;
    const cx = s.x + nrm[0] * half, cz = s.z + nrm[1] * half;
    fb.boxC("metal", cx, cz, Math.abs(tan[0]) ? doorW + 0.3 : 0.2, Math.abs(tan[1]) ? doorW + 0.3 : 0.2, yy, yy + 0.25, rgb(0x6e747c), 0b111111);
    fb.build(matMap, g, { name: `frame:${c.id}` });
    // landing indicator
    const ib = new GeoBin(); ib.boxC("glow", cx + nrm[0] * 0.05, cz + nrm[1] * 0.05, Math.abs(tan[0]) ? 0.3 : 0.04, Math.abs(tan[1]) ? 0.3 : 0.04, yy + 0.35, yy + 0.5, rgb(0xff8a3d, 3), 0b111111);
    ib.build(matMap, g, { name: `ind:${c.id}` });
  }
  const node: CabNode = { def: c, group: g, doors: cabDoors, open: 0, target: 0, hall, at: c.floors[0] };
  cab.position.y = floorY(c.floors[0]);
  return node;
}

function animateCab(c: CabNode, dt: number) {
  const cab = c.group.getObjectByName("cab") as THREE.Object3D;
  const y = floorY(1) + (c.at - 1) * 5;
  cab.position.y += (y - cab.position.y) * Math.min(1, dt * 14);
  c.open += Math.sign(c.target - c.open) * Math.min(Math.abs(c.target - c.open), dt / 0.8);
  const slide = (leaves: THREE.Mesh[], o: number, tan: [number, number]) => {
    leaves.forEach((m, i) => { const k = i === 0 ? -1 : 1, b = m.userData.base as [number, number]; m.position.x = b[0] + tan[0] * k * o * 0.7; m.position.z = b[1] + tan[1] * k * o * 0.7; });
  };
  const nrm = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[c.def.doorSide] as [number, number];
  const tan: [number, number] = [Math.abs(nrm[1]), Math.abs(nrm[0])];
  slide(c.doors, c.open, tan);
  for (const [f, h] of c.hall) {
    const here = Math.abs(c.at - f) < 0.12;
    const t = here ? c.open : 0;
    h.open += (t - h.open) * Math.min(1, dt * 10);
    slide(h.leaves, h.open, tan);
  }
}
void archetypeFor;
