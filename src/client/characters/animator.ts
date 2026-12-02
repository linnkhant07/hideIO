import * as THREE from "three";
import type { AnimState } from "../api";

// Weight-blended AnimationMixer driver. All logical states keep their own looping/clamped action; we fade the
// weights ourselves (0.25 s) so that locomotion can be a speed-driven, phase-locked idle/walk/run blend.

type Key = "idle" | "walk" | "run" | "carry" | "rip" | "interact" | "ride" | "struggle" | "dodge" | "stunned" | "outDown" | "outSit";
type AnyAnim = AnimState;
const FADE = 0.25;
const KEYS = Object.keys({ idle: 0, walk: 0, run: 0, carry: 0, rip: 0, interact: 0, ride: 0, struggle: 0, dodge: 0, stunned: 0, outDown: 0, outSit: 0 } satisfies Record<Key, number>) as Key[];
/** Locomotion clips never play faster than this multiple of their authored speed (above it the legs look like a blur). */
const MAX_WALK_RATE = 1.25;
const MAX_RUN_RATE = 1.5;
type DodgeDir = "left" | "right" | "forward" | "backward";
// Universal Animation Library clips (CC0). One roll serves every dodge direction (the model lean differs per direction).
const DODGE_CLIP: Record<DodgeDir, string> = { left: "Roll", right: "Roll", forward: "Roll", backward: "Roll" };

const CLIP: Record<Key, string> = {
  idle: "Idle_Loop",
  walk: "Jog_Fwd_Loop",
  run: "Sprint_Loop",
  carry: "Walk_Carry_Loop",
  rip: "Interact",
  interact: "PickUp_Table",
  ride: "Idle_Rail_Loop",
  struggle: "Hit_Chest",
  dodge: "Roll",
  stunned: "Hit_Head",
  outDown: "Sitting_Enter",
  outSit: "Sitting_Idle_Loop",
};

export interface Locomotion {
  walkSpeed: number;  // m/s at which the walk clip's stance foot is stationary (timeScale 1)
  runSpeed: number;
  walkOffset: number; // seconds into the clip where the left foot is furthest forward
  runOffset: number;
  carrySpeed: number;
  carryOffset: number;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Measure stride speed + phase from the clips themselves so foot sliding is minimal for any scale. */
export function measureLocomotion(skeletonRoot: THREE.Object3D, worldScale: number, clips: Map<string, THREE.AnimationClip>): Locomotion {
  const holder = new THREE.Group();
  holder.scale.setScalar(worldScale);
  holder.add(skeletonRoot);
  const mixer = new THREE.AnimationMixer(skeletonRoot);
  const footL = skeletonRoot.getObjectByName("foot_l") as THREE.Object3D;
  const footR = skeletonRoot.getObjectByName("foot_r") as THREE.Object3D;
  const out = { walk: { v: 1, off: 0 }, run: { v: 3, off: 0 }, carry: { v: 1, off: 0 } };
  for (const [k, name] of [["walk", CLIP.walk], ["run", CLIP.run], ["carry", CLIP.carry]] as const) {
    const clip = clips.get(name);
    if (!clip) continue;
    const act = mixer.clipAction(clip);
    act.play();
    const N = 120;
    const samples: { l: THREE.Vector3; r: THREE.Vector3 }[] = [];
    for (let i = 0; i <= N; i++) {
      act.time = (i / N) * clip.duration;
      mixer.update(0);
      holder.updateMatrixWorld(true);
      // express in the (unrotated) skeleton frame: forward = +Z of the rig; holder has no extra rotation
      const root = skeletonRoot.matrixWorld.clone().invert();
      const l = new THREE.Vector3().setFromMatrixPosition(footL.matrixWorld).applyMatrix4(root).multiplyScalar(worldScale);
      const r = new THREE.Vector3().setFromMatrixPosition(footR.matrixWorld).applyMatrix4(root).multiplyScalar(worldScale);
      samples.push({ l, r });
    }
    // stance phase: foot on the ground (low) and moving backwards (-Z relative to body)
    const minY = Math.min(...samples.map((s) => Math.min(s.l.y, s.r.y)));
    const dtS = clip.duration / N;
    const speeds: number[] = [];
    for (let i = 0; i < N; i++) {
      for (const f of ["l", "r"] as const) {
        const a = samples[i][f], b = samples[i + 1][f];
        if (a.y < minY + 0.05 && b.y < minY + 0.05) speeds.push(-(b.z - a.z) / dtS);
      }
    }
    speeds.sort((x, y) => x - y);
    const v = speeds.length ? speeds[Math.floor(speeds.length / 2)] : 1.2;
    // phase reference: time when left foot is furthest forward (+Z)
    let best = 0, bz = -Infinity;
    samples.forEach((s, i) => { if (s.l.z > bz) { bz = s.l.z; best = i; } });
    out[k] = { v: Math.max(0.2, v), off: (best / N) * clip.duration };
    act.stop();
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(skeletonRoot);
  holder.remove(skeletonRoot);
  return { walkSpeed: out.walk.v, runSpeed: out.run.v, walkOffset: out.walk.off, runOffset: out.run.off, carrySpeed: out.carry.v, carryOffset: out.carry.off };
}

export class CharacterAnimator {
  readonly mixer: THREE.AnimationMixer;
  private readonly actions = {} as Record<Key, THREE.AnimationAction>;
  private readonly w: Record<Key, number> = { idle: 1, walk: 0, run: 0, carry: 0, rip: 0, interact: 0, ride: 0, struggle: 0, dodge: 0, stunned: 0, outDown: 0, outSit: 0 };
  private group: "loco" | "carry" | "rip" | "interact" | "ride" | "struggle" | "dodge" | "stunned" | "out" = "loco";
  private oneShot: AnimState | null = null;
  private oneShotAge = 0;
  private phase = 0;
  private phaseC = 0;
  private t = 0;
  private lean = 0;
  private lastSpeed = 0;
  private readonly tgt: Record<Key, number> = { idle: 0, walk: 0, run: 0, carry: 0, rip: 0, interact: 0, ride: 0, struggle: 0, dodge: 0, stunned: 0, outDown: 0, outSit: 0 };
  private readonly dodgeSet = {} as Record<DodgeDir, THREE.AnimationAction>;
  private dodgeDir: DodgeDir = "left";
  private moveLat = 0; // unit-ish movement direction in the character's frame (+x = right, +y = forward)
  private moveFwd = 0;
  private bounce = 0;

  constructor(private readonly skeletonRoot: THREE.Object3D, private readonly model: THREE.Object3D, clips: Map<string, THREE.AnimationClip>, private readonly loco: Locomotion, startState: AnimState = "idle") {
    this.mixer = new THREE.AnimationMixer(skeletonRoot);
    KEYS.forEach((k) => {
      const clip = clips.get(CLIP[k]) ?? clips.get("Idle_Loop");
      if (!clip) throw new Error(`missing clip ${CLIP[k]}`);
      const a = this.mixer.clipAction(clip);
      a.setEffectiveWeight(0);
      a.setEffectiveTimeScale(1);
      if (k === "dodge" || k === "stunned" || k === "outDown") {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
      a.play();
      this.actions[k] = a;
    });
    for (const d of Object.keys(DODGE_CLIP) as DodgeDir[]) {
      const clip = clips.get(DODGE_CLIP[d]) ?? this.actions.dodge.getClip();
      const a = d === "left" ? this.actions.dodge : this.mixer.clipAction(clip);
      if (a !== this.actions.dodge) {
        a.setEffectiveWeight(0);
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
        a.play();
        a.paused = true;
      }
      this.dodgeSet[d] = a;
    }
    this.actions.walk.setEffectiveTimeScale(0);
    this.actions.run.setEffectiveTimeScale(0);
    this.actions.carry.setEffectiveTimeScale(0);
    for (const k of ["rip", "interact", "ride", "struggle", "dodge", "stunned", "outDown"] as Key[]) this.actions[k].paused = true;
    this.phase = Math.random();
    this.group = this.toGroup(startState);
    this.snapWeights();
    this.mixer.update(0); // first frame is already posed: no T-pose
  }

  private toGroup(a: AnimState): CharacterAnimator["group"] {
    return a === "idle" || a === "walk" || a === "run" ? "loco" : a === "out" ? "out" : a;
  }

  private snapWeights(): void {
    const t = this.targets(this.lastSpeed);
    KEYS.forEach((k) => (this.w[k] = t[k]));
    if (this.group === "out") { this.actions.outDown.paused = false; this.actions.outDown.time = this.actions.outDown.getClip().duration; this.w.outDown = 0; this.w.outSit = 1; }
  }

  playOneShot(anim: AnimState): void {
    if (anim === "idle" || anim === "walk" || anim === "run" || anim === "out" || anim === "carry" || anim === "ride" || anim === "interact") return;
    this.oneShot = anim;
    this.oneShotAge = 0;
    this.enter(this.toGroup(anim), anim);
  }

  private enter(g: CharacterAnimator["group"], anim: AnimState): void {
    if (g === this.group && this.oneShot === null) return;
    this.group = g;
    const reset = (k: Key, ts = 1) => {
      const a = this.actions[k];
      a.reset();
      a.paused = false;
      a.setEffectiveTimeScale(ts);
      a.play();
    };
    switch (g) {
      case "rip": reset("rip", 1.6); break;
      case "interact": reset("interact", 0.8); break;
      case "ride": reset("ride", 1); break;
      case "struggle": reset("struggle", 1.5); break;
      case "dodge": {
        // pick the clip matching how the character was moving just before the dodge
        const mag = Math.hypot(this.moveLat, this.moveFwd);
        let d: DodgeDir = "left";
        if (mag > 0.25) d = Math.abs(this.moveLat) >= Math.abs(this.moveFwd) ? (this.moveLat < 0 ? "left" : "right") : this.moveFwd >= 0 ? "forward" : "backward";
        if (this.dodgeSet[d] !== this.actions.dodge) {
          this.actions.dodge.setEffectiveWeight(0);
          this.actions.dodge.paused = true;
          this.actions.dodge = this.dodgeSet[d];
          this.w.dodge = 0;
        }
        this.dodgeDir = d;
        const clip = this.actions.dodge.getClip();
        reset("dodge", clip.duration / 0.38);
        break;
      }
      case "stunned": reset("stunned", 0.8); break;
      case "out": reset("outDown", 1); this.actions.outSit.reset().play(); break;
      default: break;
    }
    void anim;
  }

  private targets(speed: number): Record<Key, number> {
    const t = this.tgt;
    for (let i = 0; i < KEYS.length; i++) t[KEYS[i]] = 0;
    switch (this.group) {
      case "loco": {
        const moving = smooth(0.12, 0.7, speed);
        const r = smooth(this.loco.walkSpeed * 0.95, this.loco.runSpeed * 0.9, speed);
        t.idle = 1 - moving;
        t.walk = moving * (1 - r);
        t.run = moving * r;
        break;
      }
      case "carry": {
        const moving = smooth(0.12, 0.7, speed);
        t.idle = 1 - moving;
        t.carry = moving;
        break;
      }
      case "out": {
        const down = this.actions.outDown;
        const done = down.time >= down.getClip().duration - FADE;
        t.outDown = done ? 0 : 1;
        t.outSit = done ? 1 : 0;
        break;
      }
      default: t[this.group] = 1;
    }
    return t;
  }

  /** Called every frame. `desired` = PlayerView.anim, `speed` = PlayerView.speed (m/s). */
  update(dt: number, desired: AnyAnim, speed: number, moveLat = 0, moveFwd = 0): void {
    this.t += dt;
    this.moveLat = moveLat;
    this.moveFwd = moveFwd;
    this.lastSpeed = speed;
    // one-shot lifetime
    let effective: AnyAnim = desired;
    if (this.oneShot) {
      this.oneShotAge += dt;
      const k: Key = this.oneShot as Key;
      const clip = this.actions[k].getClip();
      const dur = clip.duration / this.actions[k].getEffectiveTimeScale();
      if (this.oneShotAge >= dur) this.oneShot = null;
      else effective = this.oneShot;
    }
    const g = this.toGroup(effective);
    if (g !== this.group) {
      const keep = this.oneShot;
      this.oneShot = null;
      this.enter(g, effective);
      this.oneShot = keep;
    }

    // phase-locked locomotion
    const L = this.loco;
    const r = smooth(L.walkSpeed * 0.95, L.runSpeed * 0.9, speed);
    const walkCycle = L.walkSpeed * this.actions.walk.getClip().duration;
    const runCycle = L.runSpeed * this.actions.run.getClip().duration;
    const cycle = walkCycle + (runCycle - walkCycle) * r;
    const wc = this.actions.walk.getClip().duration, rc = this.actions.run.getClip().duration;
    // stride-matched playback, but capped: authored-speed multiple of the blended clip may not exceed the cap
    const maxRate = MAX_WALK_RATE + (MAX_RUN_RATE - MAX_WALK_RATE) * r;
    const cyclesPerSec = Math.min(speed / cycle, maxRate / (wc + (rc - wc) * r));
    if (this.group === "loco" && speed > 0.05) this.phase = (this.phase + dt * cyclesPerSec) % 1;
    this.actions.walk.time = (((this.phase * wc + L.walkOffset) % wc) + wc) % wc;
    this.actions.run.time = (((this.phase * rc + L.runOffset) % rc) + rc) % rc;
    const cc = this.actions.carry.getClip().duration;
    if (this.group === "carry" && speed > 0.05) this.phaseC = (this.phaseC + dt * Math.min(speed / Math.max(0.2, L.carrySpeed * cc), 1.5 / cc)) % 1;
    this.actions.carry.time = (((this.phaseC * cc + L.carryOffset) % cc) + cc) % cc;
    this.actions.idle.timeScale = 1;

    // weight fade
    const tgt = this.targets(speed);
    const step = dt / FADE;
    KEYS.forEach((k) => {
      const d = tgt[k] - this.w[k];
      this.w[k] += Math.abs(d) <= step ? d : Math.sign(d) * step;
      this.actions[k].setEffectiveWeight(this.w[k]);
    });

    this.mixer.update(dt);

    // procedural polish on top of the clips
    // Above the capped rate the feet would slide, so sell the speed with a deeper forward lean and a springier bounce.
    const run = this.group === "loco" ? smooth(2, 6, speed) : 0;
    const over = this.group === "loco" ? smooth(1.0, 2.2, speed / Math.max(0.1, this.loco.runSpeed * MAX_RUN_RATE)) : 0;
    const leanTarget = -(run * 0.1 + over * 0.14); // model faces -Z: negative x-rotation pitches the head forward
    this.lean += (leanTarget - this.lean) * Math.min(1, dt * 8);
    this.bounce += ((over * 0.05 * Math.abs(Math.sin(this.phase * Math.PI * 2 * 2))) - this.bounce) * Math.min(1, dt * 20);
    const m = this.model;
    m.position.y = this.bounce;
    m.rotation.x = this.lean;
    m.rotation.z = 0;
    if (this.group === "struggle") { m.rotation.z = Math.sin(this.t * 38) * 0.09; m.rotation.x -= 0.1; }
    if (this.group === "stunned") m.rotation.z = Math.sin(this.t * 6) * 0.07;
    if (this.group === "rip") m.rotation.x -= 0.14;
    if (this.group === "dodge") {
      const a = this.actions.dodge;
      const k = Math.min(1, a.time / Math.max(0.01, a.getClip().duration));
      const bump = Math.sin(k * Math.PI);
      // +z rotation leans the head to the character's left
      if (this.dodgeDir === "left") m.rotation.z = bump * 0.35;
      else if (this.dodgeDir === "right") m.rotation.z = -bump * 0.35;
      else m.rotation.x += (this.dodgeDir === "forward" ? -1 : 1) * bump * 0.25;
    }
    void this.skeletonRoot;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.skeletonRoot);
  }

  get state(): string {
    return this.group;
  }
}
