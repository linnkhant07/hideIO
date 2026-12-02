import * as THREE from "three";

// Team-colour marker above allies. Only a coloured chevron: never text, never role info.
// Two sprites: a faded one that ignores depth (visible through walls) and a crisp depth-tested one.
const TEAM_COLORS = [0xffffff, 0xff4f87, 0x38b6ff, 0xffd23f, 0x5ee6a8, 0xb68cff];

const cache = new Map<number, THREE.CanvasTexture>();
function chevron(color: number): THREE.CanvasTexture {
  const hit = cache.get(color);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const css = "#" + color.toString(16).padStart(6, "0");
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(8, 14); g.lineTo(32, 54); g.lineTo(56, 14); g.lineTo(32, 26); g.closePath();
  g.fillStyle = css; g.fill();
  g.lineWidth = 6; g.strokeStyle = "#ffffff"; g.stroke();
  g.fillStyle = css; g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set(color, t);
  return t;
}

export class Nameplate {
  readonly group = new THREE.Group();
  private readonly near: THREE.Sprite;
  private readonly far: THREE.Sprite;
  private t = Math.random() * 6;
  constructor(team: number) {
    const tex = chevron(TEAM_COLORS[team % TEAM_COLORS.length]);
    this.far = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true, opacity: 0.35, toneMapped: false }));
    this.near = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, depthWrite: false, transparent: true, opacity: 1, toneMapped: false }));
    this.far.renderOrder = 10;
    this.near.renderOrder = 11;
    this.far.scale.setScalar(0.34);
    this.near.scale.setScalar(0.34);
    this.group.add(this.far, this.near);
  }
  /** the see-through (faded) copy costs a draw call; budget it for the nearest allies only */
  setThroughWalls(on: boolean): void {
    this.far.visible = on;
  }
  update(dt: number, height: number): void {
    this.t += dt;
    this.group.position.y = height + 0.35 + Math.sin(this.t * 3) * 0.04;
  }
  dispose(): void {
    this.group.removeFromParent();
    this.far.material.dispose();
    this.near.material.dispose();
  }
}
