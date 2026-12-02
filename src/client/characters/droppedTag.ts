import * as THREE from "three";
import { TAG_H, TAG_W } from "./tagMesh";

// Floor tag for revive modes: slow bob + spin, pulsing additive glow ring.
let ringTex: THREE.CanvasTexture | null = null;
function glowRingTexture(): THREE.CanvasTexture {
  if (ringTex) return ringTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const grad = g.createRadialGradient(64, 64, 20, 64, 64, 62);
  grad.addColorStop(0, "rgba(255,230,120,0)");
  grad.addColorStop(0.62, "rgba(255,225,110,0.95)");
  grad.addColorStop(0.8, "rgba(255,120,190,0.45)");
  grad.addColorStop(1, "rgba(255,120,190,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  ringTex = new THREE.CanvasTexture(c);
  ringTex.colorSpace = THREE.SRGBColorSpace;
  return ringTex;
}

export class DroppedTag {
  readonly group = new THREE.Group();
  private readonly tag: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly tagMat: THREE.MeshBasicMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly geo = new THREE.PlaneGeometry(TAG_W * 0.9, TAG_H * 0.9);
  private t = Math.random() * 6;
  private age = 0;
  private readonly tex: THREE.Texture;

  constructor(readonly owner: string, tex: THREE.Texture, x: number, z: number, private readonly ownsTexture = false) {
    this.tex = tex;
    this.tagMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false, alphaTest: 0.45 });
    this.tag = new THREE.Mesh(this.geo, this.tagMat);
    this.tag.rotation.x = -Math.PI / 2;
    this.ringMat = new THREE.MeshBasicMaterial({ map: glowRingTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    // ring UV is square; RingGeometry UVs map radially so reuse the same gradient by planar mapping
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.02;
    this.ring.renderOrder = 1;
    this.group.add(this.ring, this.tag);
    this.group.position.set(x, 0, z);
    this.group.scale.setScalar(0.01);
  }

  update(dt: number): void {
    this.t += dt;
    this.age += dt;
    const pop = Math.min(1, this.age / 0.35);
    const s = 1 - Math.pow(1 - pop, 3) * (1 + 0.4 * Math.cos(pop * 6));
    this.group.scale.setScalar(Math.max(0.01, s));
    this.tag.position.y = 0.32 + Math.sin(this.t * 2.6) * 0.07;
    this.tag.rotation.z = this.t * 1.2;
    const pulse = 0.65 + 0.35 * Math.sin(this.t * 4);
    this.ringMat.opacity = pulse;
    this.ring.scale.setScalar(0.9 + 0.12 * Math.sin(this.t * 4));
  }

  dispose(): void {
    this.group.removeFromParent();
    this.geo.dispose();
    this.ring.geometry.dispose();
    this.tagMat.dispose();
    this.ringMat.dispose();
    if (this.ownsTexture) this.tex.dispose();
  }
}
