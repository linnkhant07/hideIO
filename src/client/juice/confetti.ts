import * as THREE from "three";

// One InstancedMesh pool (300 paper strips) re-used ring-buffer style. Added to a group the caller parents under render.scene.
export const CONFETTI_POOL = 300;
const PALETTE = [0xffd93d, 0xff5c9e, 0x6cf0c2, 0x8ec5ff, 0xffffff, 0xff9a3c];
const GRAVITY = -7;

export interface Confetti {
  group: THREE.Group;
  burst(x: number, y: number, z: number, count: number, power?: number): void;
  update(dt: number): void;
  readonly aliveCount: number;
  dispose(): void;
}

export function createConfetti(isReduced: () => boolean = () => false): Confetti {
  const group = new THREE.Group();
  group.name = "confetti";
  const geo = new THREE.PlaneGeometry(0.09, 0.055);
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
  const mesh = new THREE.InstancedMesh(geo, mat, CONFETTI_POOL);
  mesh.frustumCulled = false;
  mesh.visible = false;
  group.add(mesh);

  const pos = new Float32Array(CONFETTI_POOL * 3), vel = new Float32Array(CONFETTI_POOL * 3);
  const rot = new Float32Array(CONFETTI_POOL * 3), spin = new Float32Array(CONFETTI_POOL * 3);
  const life = new Float32Array(CONFETTI_POOL), maxLife = new Float32Array(CONFETTI_POOL);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let next = 0, alive = 0;
  for (let i = 0; i < CONFETTI_POOL; i++) { dummy.scale.setScalar(0); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); mesh.setColorAt(i, color.setHex(0xffffff)); }

  const rnd = (a: number, b: number) => a + Math.random() * (b - a);

  return {
    group,
    burst(x, y, z, count, power = 1) {
      const n = Math.min(CONFETTI_POOL, isReduced() ? 0 : Math.round(count));
      for (let k = 0; k < n; k++) {
        const i = next; next = (next + 1) % CONFETTI_POOL;
        if (life[i] <= 0) alive++;
        const a = rnd(0, Math.PI * 2), up = rnd(2.5, 6.5) * power, sp = rnd(0.8, 3.2) * power;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        vel[i * 3] = Math.cos(a) * sp; vel[i * 3 + 1] = up; vel[i * 3 + 2] = Math.sin(a) * sp;
        rot[i * 3] = rnd(0, 6.28); rot[i * 3 + 1] = rnd(0, 6.28); rot[i * 3 + 2] = rnd(0, 6.28);
        spin[i * 3] = rnd(-12, 12); spin[i * 3 + 1] = rnd(-12, 12); spin[i * 3 + 2] = rnd(-12, 12);
        life[i] = maxLife[i] = rnd(1.4, 2.6);
        mesh.setColorAt(i, color.setHex(PALETTE[(Math.random() * PALETTE.length) | 0]));
      }
      if (n > 0 && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (alive > 0) mesh.visible = true;
    },
    update(dt) {
      if (alive === 0) return;
      const d = Math.min(dt, 0.05);
      for (let i = 0; i < CONFETTI_POOL; i++) {
        if (life[i] <= 0) continue;
        life[i] -= d;
        if (life[i] <= 0) { alive--; dummy.scale.setScalar(0); dummy.position.set(0, -100, 0); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); continue; }
        const drag = Math.exp(-1.6 * d);
        vel[i * 3] *= drag; vel[i * 3 + 2] *= drag;
        vel[i * 3 + 1] = Math.max(-1.6, vel[i * 3 + 1] + GRAVITY * d); // paper flutters: low terminal velocity
        for (let c = 0; c < 3; c++) { pos[i * 3 + c] += vel[i * 3 + c] * d; rot[i * 3 + c] += spin[i * 3 + c] * d; }
        if (pos[i * 3 + 1] < 0.02) { pos[i * 3 + 1] = 0.02; vel[i * 3 + 1] = 0; spin[i * 3] = spin[i * 3 + 1] = spin[i * 3 + 2] = 0; vel[i * 3] *= 0.2; vel[i * 3 + 2] *= 0.2; }
        const fade = Math.min(1, life[i] / 0.5);
        dummy.position.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
        dummy.rotation.set(rot[i * 3], rot[i * 3 + 1], rot[i * 3 + 2]);
        dummy.scale.setScalar(fade);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (alive === 0) mesh.visible = false;
    },
    get aliveCount() { return alive; },
    dispose() { geo.dispose(); mat.dispose(); mesh.dispose(); group.removeFromParent(); },
  };
}
