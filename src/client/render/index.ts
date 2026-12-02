import * as THREE from "three";
import type { RenderApi } from "../api";
import type { Mode } from "../../shared/types";
import { buildArena, type Arena, type FootprintReport } from "./arena";
import { CameraRig, type OrbitParams } from "./cameraRig";
import { DebugOverlay } from "./debugOverlay";
import { loadEnvironment } from "./environment";
import { createLighting, type Lighting } from "./lighting";
import { createPostFx, type PostFx } from "./postfx";
import { QUALITY_PRESETS, type Quality } from "./quality";
import { createRenderer } from "./renderer";
import { setMaxAnisotropy } from "./textures";

/** Extras beyond the frozen RenderApi (harness, QA, camera modes). Cast the result of createRender() to use them. */
export interface RenderExtras extends RenderApi {
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  setReduceMotion(on: boolean): void;
  setOrbit(o: OrbitParams | null): void;
  verifyFootprints(): FootprintReport[];
  readonly stats: { fps: number; calls: number; triangles: number };
  /** True from `webglcontextlost` until the GPU resources (composer, env, shadow map, arena) are rebuilt. render() is a no-op meanwhile. */
  readonly contextLost: boolean;
  /** Subscribe to context loss/restore (session should pause on loss). Returns an unsubscribe fn. Also fired as window events `hideio:contextlost` / `hideio:contextrestored`. */
  onContextChange(cb: (lost: boolean) => void): () => void;
}

export function createRender(): RenderApi {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf3d9ff);
  let renderer!: THREE.WebGLRenderer;
  let rig!: CameraRig;
  let post!: PostFx;
  let lighting!: Lighting;
  let overlay: DebugOverlay | null = null;
  let arena: Arena | null = null;
  let quality: Quality = "high";
  let canvasEl!: HTMLCanvasElement;
  let lost = false;
  let epoch = 0; // bumps on every loss so an interrupted restore never publishes stale resources
  const listeners = new Set<(lost: boolean) => void>();
  const emit = (isLost: boolean) => {
    listeners.forEach((cb) => { try { cb(isLost); } catch (e) { console.error("[render] context listener", e); } });
    window.dispatchEvent(new CustomEvent(isLost ? "hideio:contextlost" : "hideio:contextrestored"));
  };
  const stats = { fps: 0, calls: 0, triangles: 0 };

  const applyQuality = () => {
    const q = QUALITY_PRESETS[quality];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatioCap));
    lighting.setShadowSize(q.shadowMapSize);
    lighting.setAccentCount(q.dynamicLights);
    post.apply(q);
    api.resize();
  };

  const onLost = (e: Event) => {
    e.preventDefault(); // required, otherwise the browser never fires webglcontextrestored
    if (lost) return;
    lost = true; epoch++;
    emit(true);
  };
  const onRestored = async () => {
    const mine = epoch;
    try {
      // three re-initialises its own state/extensions in its listener (registered first). Everything that
      // lives in a render target or was created on the dead context is rebuilt here.
      post.dispose();
      post = createPostFx(renderer, scene, rig.camera);
      lighting.hero.shadow.map?.dispose(); lighting.hero.shadow.map = null;
      await loadEnvironment(renderer, scene);
      if (arena) { scene.remove(arena.group); arena.dispose(); arena = null; }
      const fresh = await buildArena();
      if (mine !== epoch) { fresh.dispose(); return; }
      arena = fresh; scene.add(fresh.group);
      applyQuality();
      lost = false;
      emit(false);
    } catch (err) {
      console.error("[render] context restore failed", err);
    }
  };

  const api: RenderExtras = {
    scene,
    get camera() { return rig.camera; },
    get renderer() { return renderer; },
    get stats() { return overlay ? overlay.stats : stats; },
    get contextLost() { return lost; },
    onContextChange(cb) { listeners.add(cb); return () => { listeners.delete(cb); }; },
    async init(canvas) {
      canvasEl = canvas;
      const debug = new URLSearchParams(location.search).get("debug") === "1";
      renderer = createRenderer(canvas, debug);
      canvas.addEventListener("webglcontextlost", onLost, false);
      canvas.addEventListener("webglcontextrestored", onRestored, false);
      setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());
      rig = new CameraRig(innerWidth / innerHeight);
      lighting = createLighting([18, -12]);
      scene.add(lighting.group);
      post = createPostFx(renderer, scene, rig.camera);
      await loadEnvironment(renderer, scene);
      if (debug) overlay = new DebugOverlay(renderer);
      applyQuality();
    },
    async buildArena(_mode: Mode) {
      // build first, then swap: the old arena stays on screen until the new one is ready (no empty-void frames)
      const next = await buildArena();
      if (arena) { scene.remove(arena.group); arena.dispose(); }
      arena = next;
      scene.add(next.group);
    },
    setCamera(p) { rig.set(p); },
    render(dt) {
      if (lost) return;
      renderer.info.reset();
      post.render(dt);
      overlay?.update(dt);
      stats.calls = renderer.info.render.calls; stats.triangles = renderer.info.render.triangles;
    },
    setQuality(q) { quality = q; if (renderer) applyQuality(); },
    resize() {
      const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
      rig.resize(w / h);
      if (lost) return;
      post.setSize(w, h);
      canvasEl.style.display = "block";
    },
    setReduceMotion(on) { rig.reduceMotion = on; },
    setOrbit(o) { rig.setOrbit(o); },
    verifyFootprints() { return arena ? arena.verifyFootprints() : []; },
  };
  return api;
}
