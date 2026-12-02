import * as THREE from "three";
import { T } from "../../shared/game";

const FOV_BASE = 75;
const FOV_SPRINT = 4;

interface CameraParams { x: number; y: number; z: number; yaw: number; pitch: number; lookBack: boolean; offset: { x: number; y: number; roll: number } }
export interface OrbitParams { x: number; z: number; radius: number; height: number; angle: number; lookY?: number }

/** First-person camera with sprint FOV lerp, optional head bob, look-back, juice offset; plus an orbit mode. */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  reduceMotion: boolean;
  private orbit: OrbitParams | null = null;
  private fov = FOV_BASE;
  private bob = 0;
  private bobAmp = 0;
  private lastX = NaN; private lastZ = NaN; private lastT = 0;
  private speed = 0;
  private offsetQ = new THREE.Quaternion();
  private tmpEuler = new THREE.Euler(0, 0, 0, "YXZ");
  private tmpV = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(FOV_BASE, aspect, 0.05, 120);
    this.reduceMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  setOrbit(o: OrbitParams | null) { this.orbit = o; }

  set(p: CameraParams, now = performance.now()) {
    const cam = this.camera;
    const dtS = this.lastT ? Math.min(0.1, (now - this.lastT) / 1000) : 0;
    if (dtS > 0 && !Number.isNaN(this.lastX)) {
      const v = Math.hypot(p.x - this.lastX, p.z - this.lastZ) / dtS;
      this.speed += (Math.min(v, 12) - this.speed) * Math.min(1, dtS * 12);
    }
    this.lastX = p.x; this.lastZ = p.z; this.lastT = now;

    if (this.orbit) {
      const o = this.orbit;
      cam.position.set(o.x + Math.sin(o.angle) * o.radius, o.height, o.z + Math.cos(o.angle) * o.radius);
      cam.lookAt(o.x, o.lookY ?? 1.1, o.z);
      this.lerpFov(FOV_BASE, dtS);
      return;
    }

    const sprinting = this.speed > (T.walkSpeed + T.sprintSpeed) / 2 - 0.2;
    this.lerpFov(FOV_BASE + (sprinting ? FOV_SPRINT : 0), dtS);

    // head bob: amplitude follows movement speed, stays 0 under reduce-motion
    const target = this.reduceMotion ? 0 : Math.min(1, this.speed / T.sprintSpeed);
    this.bobAmp += (target - this.bobAmp) * Math.min(1, dtS * 8);
    this.bob += dtS * (6 + this.speed * 1.4);
    const bobY = Math.sin(this.bob * 2) * 0.022 * this.bobAmp;
    const bobX = Math.sin(this.bob) * 0.012 * this.bobAmp;

    const yaw = p.yaw + (p.lookBack ? Math.PI : 0);
    this.tmpEuler.set(p.pitch, yaw, 0, "YXZ");
    cam.quaternion.setFromEuler(this.tmpEuler);
    // roll from juice is applied around the view axis
    this.offsetQ.setFromAxisAngle(this.tmpV.set(0, 0, 1), p.offset.roll);
    cam.quaternion.multiply(this.offsetQ);
    cam.position.set(p.x, p.y + bobY, p.z);
    cam.translateX(p.offset.x + bobX);
    cam.translateY(p.offset.y);
  }

  private lerpFov(target: number, dt: number) {
    const f = this.fov + (target - this.fov) * Math.min(1, dt * 8);
    if (Math.abs(f - this.camera.fov) > 0.01) { this.fov = f; this.camera.fov = f; this.camera.updateProjectionMatrix(); }
    else this.fov = f;
  }

  resize(aspect: number) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
}
