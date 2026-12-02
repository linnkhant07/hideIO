import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Cell } from "./textures";

export type RGB = [number, number, number];
const tmpC = new THREE.Color();
/** Hex (sRGB) -> linear RGB triple, optionally multiplied (values >1 feed bloom on unlit "glow" batches). */
export function col(hex: number | string, mul = 1): RGB {
  tmpC.set(hex as THREE.ColorRepresentation);
  return [tmpC.r * mul, tmpC.g * mul, tmpC.b * mul];
}

interface Bounds { minX: number; maxX: number; minZ: number; maxZ: number; maxY: number }

/**
 * Collects static geometry per material key (vertex-coloured), applies the current world matrix and merges each key
 * into a single mesh. `owner` ties added geometry to a collision box so arena footprints can be verified.
 */
export class Batch {
  m = new THREE.Matrix4();
  owner = -1;
  readonly ownerBounds = new Map<number, Bounds>();
  private lists = new Map<string, THREE.BufferGeometry[]>();
  private tmpBox = new THREE.Box3();

  at(x: number, y: number, z: number, ry = 0) {
    this.m.makeRotationY(ry).setPosition(x, y, z);
    return this;
  }
  reset() { this.m.identity(); return this; }

  add(key: string, g: THREE.BufferGeometry, color: RGB, count = true) {
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = color[0]; arr[i * 3 + 1] = color[1]; arr[i * 3 + 2] = color[2]; }
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
    g.applyMatrix4(this.m);
    if (count && this.owner >= 0) {
      this.tmpBox.setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);
      const b = this.ownerBounds.get(this.owner) ?? { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, maxY: 0 };
      b.minX = Math.min(b.minX, this.tmpBox.min.x); b.maxX = Math.max(b.maxX, this.tmpBox.max.x);
      b.minZ = Math.min(b.minZ, this.tmpBox.min.z); b.maxZ = Math.max(b.maxZ, this.tmpBox.max.z); b.maxY = Math.max(b.maxY, this.tmpBox.max.y);
      this.ownerBounds.set(this.owner, b);
    }
    let l = this.lists.get(key); if (!l) this.lists.set(key, (l = []));
    l.push(g);
  }

  /** Axis-aligned box centred at (x,y+h/2,z) in the current local frame; ry rotates about its own centre. */
  box(key: string, w: number, h: number, d: number, x: number, y: number, z: number, color: RGB, count = true, ry = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    g.translate(x, y + h / 2, z);
    this.add(key, g, color, count);
  }

  cyl(key: string, rt: number, rb: number, h: number, x: number, y: number, z: number, color: RGB, seg = 10, count = true, axis: "y" | "x" | "z" = "y") {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg);
    if (axis === "x") g.rotateZ(Math.PI / 2); else if (axis === "z") g.rotateX(Math.PI / 2);
    g.translate(x, y + (axis === "y" ? h / 2 : 0), z);
    this.add(key, g, color, count);
  }

  blob(key: string, r: number, x: number, y: number, z: number, color: RGB, count = false, sx = 1, sy = 1, sz = 1) {
    const g = new THREE.IcosahedronGeometry(r, 1);
    g.scale(sx, sy, sz); g.translate(x, y, z);
    this.add(key, g, color, count);
  }

  /** Vertical quad facing local +z. uv rect optional (atlas cell); tile>0 repeats texture across width. */
  quad(key: string, w: number, h: number, x: number, y: number, z: number, color: RGB, cell?: Cell, count = false, ry = 0, rx = 0) {
    const g = new THREE.PlaneGeometry(w, h);
    if (cell) {
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, cell.u0 + uv.getX(i) * (cell.u1 - cell.u0), cell.v0 + uv.getY(i) * (cell.v1 - cell.v0));
    }
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    this.add(key, g, color, count);
  }

  /** Plane with texture repeated (uScale,vScale times). */
  tiled(key: string, w: number, h: number, uScale: number, vScale: number, x: number, y: number, z: number, color: RGB, ry = 0, rx = 0) {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    this.add(key, g, color, false);
  }

  build(materials: Record<string, THREE.Material>, flags: Record<string, { cast?: boolean; receive?: boolean }>, parent: THREE.Group) {
    for (const [key, list] of this.lists) {
      const geo = mergeGeometries(list, false);
      if (!geo) continue;
      list.forEach((g) => g.dispose());
      const mat = materials[key];
      if (!mat) throw new Error(`arena: no material for batch '${key}'`);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `batch:${key}`;
      mesh.castShadow = flags[key]?.cast ?? false;
      mesh.receiveShadow = flags[key]?.receive ?? true;
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
    }
  }
}
