import * as THREE from "three";

export type RGB = [number, number, number];
const tc = new THREE.Color();
/** sRGB hex -> linear RGB triple (optionally scaled; > 1 feeds bloom on the glow material). */
export function rgb(hex: number, mul = 1): RGB { tc.set(hex); return [tc.r * mul, tc.g * mul, tc.b * mul]; }

interface Acc { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[] }

/** Collects axis-aligned boxes / quads per material key with world-metre UVs + vertex colours, then emits one merged mesh per key. */
export class GeoBin {
  private acc = new Map<string, Acc>();
  private a(key: string): Acc { let a = this.acc.get(key); if (!a) this.acc.set(key, (a = { pos: [], nor: [], uv: [], col: [], idx: [] })); return a; }
  get empty() { return this.acc.size === 0; }

  /** One quad from 4 corners (counter-clockwise seen from the normal side). uv in metres via (u,v) origin + extents. */
  quad(key: string, p: [number, number, number][], n: [number, number, number], uvs: [number, number][], c: RGB) {
    const a = this.a(key), base = a.pos.length / 3;
    for (let i = 0; i < 4; i++) { a.pos.push(...p[i]); a.nor.push(...n); a.uv.push(...uvs[i]); a.col.push(...c); }
    a.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Box from min/max corners. faces: bitmask top=1 bottom=2 north(-z)=4 south(+z)=8 west(-x)=16 east(+x)=32. */
  box(key: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: RGB, faces = 0b111101, uvScale = 1) {
    const s = uvScale;
    const w = (x1 - x0) * s, h = (y1 - y0) * s, d = (z1 - z0) * s;
    const ox = x0 * s, oy = y0 * s, oz = z0 * s;
    if (faces & 1) this.quad(key, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], [[ox, oz + d], [ox + w, oz + d], [ox + w, oz], [ox, oz]], c);
    if (faces & 2) this.quad(key, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], [[ox, oz], [ox + w, oz], [ox + w, oz + d], [ox, oz + d]], c);
    if (faces & 4) this.quad(key, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], [[ox + w, oy], [ox, oy], [ox, oy + h], [ox + w, oy + h]], c);
    if (faces & 8) this.quad(key, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [[ox, oy], [ox + w, oy], [ox + w, oy + h], [ox, oy + h]], c);
    if (faces & 16) this.quad(key, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], [[oz, oy], [oz + d, oy], [oz + d, oy + h], [oz, oy + h]], c);
    if (faces & 32) this.quad(key, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], [[oz + d, oy], [oz, oy], [oz, oy + h], [oz + d, oy + h]], c);
  }

  /** Centre-based footprint helper. */
  boxC(key: string, cx: number, cz: number, w: number, d: number, y0: number, y1: number, c: RGB, faces?: number, uvScale?: number) {
    this.box(key, cx - w / 2, y0, cz - d / 2, cx + w / 2, y1, cz + d / 2, c, faces, uvScale);
  }

  /** Horizontal quad facing up (+1) or down (-1) at height y. */
  flat(key: string, cx: number, cz: number, w: number, d: number, y: number, c: RGB, dir: 1 | -1 = 1, uvScale = 1) {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    if (dir > 0) this.quad(key, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], [[x0 * uvScale, z1 * uvScale], [x1 * uvScale, z1 * uvScale], [x1 * uvScale, z0 * uvScale], [x0 * uvScale, z0 * uvScale]], c);
    else this.quad(key, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, -1, 0], [[x0 * uvScale, z0 * uvScale], [x1 * uvScale, z0 * uvScale], [x1 * uvScale, z1 * uvScale], [x0 * uvScale, z1 * uvScale]], c);
  }

  /** Vertical rectangle facing yaw (0 faces -z), centred at (cx, cz), spanning y0..y1, width w, with uv rect (u0,v0,u1,v1). */
  panel(key: string, cx: number, cz: number, yaw: number, w: number, y0: number, y1: number, c: RGB, uv: [number, number, number, number] = [0, 0, 1, 1]) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    // local +x (right when looking at the face from outside) = (cos, -sin) in world for facing (-sin,-cos)
    const rx = -cs, rz = sn;
    const hx = rx * w / 2, hz = rz * w / 2;
    const nx = -sn, nz = -cs;
    this.quad(key, [[cx - hx, y0, cz - hz], [cx + hx, y0, cz + hz], [cx + hx, y1, cz + hz], [cx - hx, y1, cz - hz]], [nx, 0, nz],
      [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]], c);
  }

  /** Raw triangle strip helper for slanted quads (stairs, belts). */
  free(key: string, p: [number, number, number][], uvs: [number, number][], c: RGB) {
    const u = new THREE.Vector3(...p[1]).sub(new THREE.Vector3(...p[0])), v = new THREE.Vector3(...p[3]).sub(new THREE.Vector3(...p[0]));
    const n = u.cross(v).normalize();
    this.quad(key, p, [n.x, n.y, n.z], uvs, c);
  }

  build(materials: Record<string, THREE.Material | THREE.Material[]>, parent: THREE.Object3D, opts: { cast?: (key: string) => boolean; receive?: (key: string) => boolean; name?: string; mats?: Set<THREE.BufferGeometry> } = {}): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [key, a] of this.acc) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(a.pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(a.nor, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(a.uv, 2));
      g.setAttribute("color", new THREE.Float32BufferAttribute(a.col, 3));
      g.setIndex(a.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(a.idx, 1) : new THREE.Uint16BufferAttribute(a.idx, 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      const m = materials[key];
      if (!m) throw new Error(`GeoBin: no material '${key}'`);
      const mesh = new THREE.Mesh(g, m as THREE.Material);
      mesh.name = `${opts.name ?? "bin"}:${key}`;
      mesh.castShadow = opts.cast?.(key) ?? false;
      mesh.receiveShadow = opts.receive?.(key) ?? true;
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
      out.push(mesh);
    }
    return out;
  }
}
