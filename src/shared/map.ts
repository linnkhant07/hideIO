import { T } from "./config";
import type { Box } from "./types";

// yaw 0 looks toward -Z (three.js camera convention); positive yaw turns left.
export const fwd = (yaw: number) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });
export const wrapAngle = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const angDiff = (a: number, b: number) => Math.abs(wrapAngle(a - b));

/** Department-store-ish arena: outer walls, shelf aisles, pillars, jail room with a door. */
export function makeMap() {
  const W = 44, D = 32, h = 3, t = 0.5;
  const map: Box[] = [
    { x: 0, z: -D / 2, w: W, d: t, h }, { x: 0, z: D / 2, w: W, d: t, h },
    { x: -W / 2, z: 0, w: t, d: D, h }, { x: W / 2, z: 0, w: t, d: D, h },
  ];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) map.push({ x: -13 + c * 8.5, z: -7 + r * 7, w: 5.5, d: 1.2, h: 2 });
  for (const [px, pz] of [[-17, 12], [-6, 12], [6, 12], [17, 12], [-17, -12]]) map.push({ x: px, z: pz, w: 1.2, d: 1.2, h });
  const jx = 18, jz = -12;
  map.push({ x: jx, z: jz - 3, w: 6, d: 0.4, h }, { x: jx - 3, z: jz, w: 0.4, d: 6, h }, { x: jx + 3, z: jz, w: 0.4, d: 6, h });
  map.push({ x: jx - 2, z: jz + 3, w: 2, d: 0.4, h }, { x: jx + 2, z: jz + 3, w: 2, d: 0.4, h }); // 2m door on the south wall
  const spawns: [number, number][] = [[-19, 14], [-8, 14], [4, 14], [14, 14], [-19, 0], [19, 2], [-19, -13], [-4, -13], [6, -13], [-10, 3]];
  return { map, bounds: { w: W, d: D }, spawns, jail: [jx, jz] as [number, number] };
}

/** Push a circle out of all boxes. Mutates p. Radial push-out = smooth sliding around corners. */
export function collide(map: Box[], p: { x: number; z: number }, r = T.radius) {
  for (const b of map) {
    const nx = Math.max(b.x - b.w / 2, Math.min(p.x, b.x + b.w / 2));
    const nz = Math.max(b.z - b.d / 2, Math.min(p.z, b.z + b.d / 2));
    const dx = p.x - nx, dz = p.z - nz; const d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = nx + (dx / d) * r; p.z = nz + (dz / d) * r; }
      else {
        const ox = b.w / 2 - Math.abs(p.x - b.x), oz = b.d / 2 - Math.abs(p.z - b.z);
        if (ox < oz) p.x += (p.x >= b.x ? 1 : -1) * (ox + r); else p.z += (p.z >= b.z ? 1 : -1) * (oz + r);
      }
    }
  }
}

/** 2D segment vs boxes: true if line of sight is clear. */
export function hasLOS(map: Box[], ax: number, az: number, bx: number, bz: number): boolean {
  for (const b of map) {
    const minX = b.x - b.w / 2, maxX = b.x + b.w / 2, minZ = b.z - b.d / 2, maxZ = b.z + b.d / 2;
    let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
    for (const [p, q] of [[-dx, ax - minX], [dx, maxX - ax], [-dz, az - minZ], [dz, maxZ - az]] as const) {
      if (Math.abs(p) < 1e-9) { if (q < 0) { t0 = 2; break; } }
      else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); }
    }
    if (t0 <= t1) return false;
  }
  return true;
}
