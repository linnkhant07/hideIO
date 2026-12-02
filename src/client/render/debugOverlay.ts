import type * as THREE from "three";

/** ?debug=1 overlay: fps, draw calls and triangles from renderer.info (whole-frame totals incl. shadow + post). */
export class DebugOverlay {
  private el: HTMLDivElement;
  private frames = 0; private acc = 0; private fps = 0; private worst = 0;
  readonly stats = { fps: 0, calls: 0, triangles: 0 };

  constructor(private renderer: THREE.WebGLRenderer) {
    const el = document.createElement("div");
    el.id = "render-debug";
    el.style.cssText = "position:fixed;right:8px;bottom:8px;z-index:50;padding:6px 9px;font:12px/1.4 ui-monospace,Menlo,monospace;color:#bfffd0;background:rgba(10,10,25,.72);border-radius:6px;pointer-events:none;white-space:pre";
    document.body.appendChild(el);
    this.el = el;
  }

  /** Call right after the frame was rendered. */
  update(dt: number) {
    this.frames++; this.acc += dt; this.worst = Math.max(this.worst, dt);
    const info = this.renderer.info;
    this.stats.calls = info.render.calls; this.stats.triangles = info.render.triangles;
    if (this.acc >= 0.5) {
      this.fps = this.frames / this.acc; this.stats.fps = this.fps;
      this.el.textContent = `${this.fps.toFixed(0)} fps (worst ${(1 / Math.max(this.worst, 1e-3)).toFixed(0)})\ncalls ${info.render.calls}  tris ${(info.render.triangles / 1000).toFixed(0)}k\ngeom ${info.memory.geometries}  tex ${info.memory.textures}`;
      this.frames = 0; this.acc = 0; this.worst = 0;
    }
  }

  dispose() { this.el.remove(); }
}
