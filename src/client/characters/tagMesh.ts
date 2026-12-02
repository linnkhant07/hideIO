import * as THREE from "three";
import type { TagType } from "../../shared/types";

// Velcro name-tag. One CanvasTexture per character, one draw call per tag.
// The tag is a subdivided plane whose vertices are bent on the CPU (18 verts) when tagTear changes:
// it peels from the right edge, curling away from the back, like ripping a velcro patch.

export const TAG_W = 0.34;  // stiff cloth patch on the back, deliberately larger than real so colour + glyph read at ~8 m
export const TAG_H = 0.21;
const SEG = 12;
const FONT_STACK = "'Jua', 'Black Han Sans', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', 'Nanum Gothic', 'Arial Rounded MT Bold', system-ui, sans-serif";

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function drawTagCanvas(canvas: HTMLCanvasElement, name: string, tagType: TagType): void {
  const c = canvas.getContext("2d");
  if (!c) return;
  const W = canvas.width, H = canvas.height;
  c.clearRect(0, 0, W, H);
  const double = tagType === "double";
  // outer rim + body (trap tags look like normal ones on purpose)
  roundRect(c, 4, 4, W - 8, H - 8, 46);
  c.fillStyle = double ? "#ffcf3a" : "#ff4f87";
  c.fill();
  roundRect(c, 20, 20, W - 40, H - 40, 34);
  c.fillStyle = "#fffdf4";
  c.fill();
  // velcro strip hint
  c.fillStyle = "#ffe3ee";
  c.fillRect(34, 32, W - 68, 12);
  // name, auto-fit; two lines when the name has a space (bigger glyphs at distance)
  const full = name.length > 0 ? name : "?";
  // long latin names: show the given name only so glyphs stay large at 8 m (Hangul names have no spaces)
  const label = full.length > 7 && full.includes(" ") ? full.slice(full.lastIndexOf(" ") + 1) : full;
  const lines = [label];
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.lineJoin = "round";
  const maxW = W - 90;
  const maxH = (H - 90) / lines.length;
  let size = Math.min(maxH * 1.05, 190);
  const fontFor = (px: number) => `bold ${px}px ${FONT_STACK}`;
  c.font = fontFor(size);
  const widest = Math.max(...lines.map((l) => c.measureText(l).width));
  if (widest > maxW) size = Math.max(40, Math.floor((size * maxW) / widest));
  c.font = fontFor(size);
  c.lineWidth = Math.max(8, size * 0.1);
  lines.forEach((l, i) => {
    const y = H / 2 + 12 + (i - (lines.length - 1) / 2) * size * 1.02;
    c.strokeStyle = "#ffffff";
    c.strokeText(l, W / 2, y);
    c.fillStyle = "#1c1b3a";
    c.fillText(l, W / 2, y);
  });
  if (double) {
    c.fillStyle = "#ff9500";
    c.font = `bold 50px ${FONT_STACK}`;
    c.fillText("x2", W - 74, 74);
  }
}

export function createTagTexture(name: string, tagType: TagType): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 320;
  drawTagCanvas(canvas, name, tagType);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  // Redraw once the self-hosted webfonts are available. The text sample makes the browser fetch the face that
  // actually covers these glyphs (Hangul names need Jua's Hangul range, not a system fallback).
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (fonts) {
    const sample = name.length > 0 ? name : "?";
    void Promise.all([fonts.load("bold 34px Jua", sample), fonts.load('bold 34px "Black Han Sans"', sample)])
      .catch(() => undefined)
      .then(() => {
        drawTagCanvas(canvas, name, tagType);
        tex.needsUpdate = true;
      });
  }
  return tex;
}

export class TagMesh {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.PlaneGeometry;
  private readonly rest: Float32Array;
  private tear = -1;

  constructor(material: THREE.Material) {
    this.geo = new THREE.PlaneGeometry(TAG_W, TAG_H, SEG, 1);
    this.rest = (this.geo.attributes.position.array as Float32Array).slice();
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.renderOrder = 2;
    this.mesh.frustumCulled = false;
    this.setTear(0);
  }

  /** t in 0..1: 0 = flat on the back, 1 = hanging off the edge. */
  setTear(t: number): void {
    t = Math.min(1, Math.max(0, t));
    if (Math.abs(t - this.tear) < 1e-3) return;
    this.tear = t;
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const a = pos.array as Float32Array;
    const half = TAG_W / 2;
    // stuck length measured from the left edge; peel front moves left as t grows
    const stuck = (1 - t) * TAG_W * 0.92;
    const curl = 3.0 + t * 3.5; // curvature (1/m) of the peeled part
    const phiMax = Math.PI * 1.1;
    for (let i = 0; i < pos.count; i++) {
      const x0 = this.rest[i * 3] + half; // 0..W from left edge
      const y0 = this.rest[i * 3 + 1];
      const s = x0 - stuck;
      let x = x0, y = y0, z = 0.004;
      if (s > 0) {
        const phi = Math.min(s * curl, phiMax);
        const extra = Math.max(0, s - phiMax / curl); // arc is capped, continue along its tangent
        x = stuck + Math.sin(phi) / curl + Math.cos(phi) * extra;
        z = 0.004 + (1 - Math.cos(phi)) / curl + Math.sin(phi) * extra;
        y = y0 + t * 0.03 * (s / TAG_W) * (y0 > 0 ? -1 : 1); // lifted corner narrows slightly
      }
      a[i * 3] = x - half;
      a[i * 3 + 1] = y;
      a[i * 3 + 2] = z;
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
  }

  dispose(): void {
    this.geo.dispose();
  }
}

export function makeTagMaterial(tex: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false, alphaTest: 0.45 });
}

/** A torn tag fluttering away. Owns the mesh until done. */
export class FlutterTag {
  age = 0;
  private readonly vel: THREE.Vector3;
  private readonly spin: THREE.Vector3;
  private readonly floorY: number;
  constructor(readonly tag: TagMesh, scene: THREE.Object3D, seed: number) {
    // keep world transform
    scene.attach(tag.mesh);
    const r = (k: number) => {
      const v = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
      return v - Math.floor(v) - 0.5;
    };
    this.vel = new THREE.Vector3(r(1) * 1.6, 1.6 + r(2), r(3) * 1.6);
    this.spin = new THREE.Vector3(r(4) * 9, r(5) * 9, r(6) * 9);
    this.floorY = 0.03;
    tag.setTear(1);
  }
  /** returns true while alive */
  update(dt: number): boolean {
    this.age += dt;
    const m = this.tag.mesh;
    this.vel.y -= 4.2 * dt;
    // air drag + sway = flutter
    this.vel.x += Math.sin(this.age * 7) * 2.4 * dt;
    this.vel.z += Math.cos(this.age * 6) * 2.4 * dt;
    this.vel.multiplyScalar(1 - Math.min(1, 1.8 * dt));
    m.position.addScaledVector(this.vel, dt);
    m.rotation.x += this.spin.x * dt;
    m.rotation.y += this.spin.y * dt;
    m.rotation.z += this.spin.z * dt;
    if (m.position.y <= this.floorY) {
      m.position.y = this.floorY;
      this.vel.set(0, 0, 0);
      this.spin.multiplyScalar(0.2);
    }
    return this.age < 1.4;
  }
  dispose(): void {
    this.tag.mesh.removeFromParent();
    this.tag.dispose();
  }
}
