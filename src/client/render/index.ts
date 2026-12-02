import * as THREE from "three";
import type { RenderApi } from "../api";
import type { FloorId, LevelData } from "../../shared/level/types";
import { buildMallLevel, type CabView, type ItemView, type LevelWorld } from "./mallLevel";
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
  /** Mall extras (call each frame / on change from session): elevator cabs from Snapshot.cabs, open gate ids (e.g. catcher pen shutters), loose items. */
  setCabs(cabs: CabView[]): void;
  setGates(openIds: string[]): void;
  setItems(items: ItemView[]): void;
  readonly level: LevelWorld | null;
  /** floors currently rendered (empty before buildLevel); characters use it to skip bodies on hidden floors */
  readonly visibleFloors: readonly FloorId[];
  setOrbit(o: OrbitParams | null): void;
  verifyFootprints(): FootprintReport[];
  readonly stats: { fps: number; calls: number; triangles: number };
  /** True from `webglcontextlost` until the GPU resources (composer, env, shadow map, arena) are rebuilt. render() is a no-op meanwhile. */
  readonly contextLost: boolean;
  /** Subscribe to context loss/restore (session should pause on loss). Returns an unsubscribe fn. Also fired as window events `hideio:contextlost` / `hideio:contextrestored`. */
  onContextChange(cb: (lost: boolean) => void): () => void;
}

const floorOf = (y: number): FloorId => Math.max(0, Math.min(4, Math.round((y - 1.6) / 5 + 1))) as FloorId;

export function createRender(): RenderApi {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf3d9ff);
  let renderer!: THREE.WebGLRenderer;
  let rig!: CameraRig;
  let post!: PostFx;
  let lighting!: Lighting;
  let overlay: DebugOverlay | null = null;
  let arena: Arena | null = null;
  let mall: LevelWorld | null = null;
  let mallData: LevelData | null = null;
  const hemiBase = new THREE.Color();
  const hemiTarget = new THREE.Color();
  let viewer = { x: 0, y: 1.6, z: 0 };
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
  let mallFloors: FloorId[] = [1];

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
      if (mallData) post.setMall(true);
      lighting.hero.shadow.map?.dispose(); lighting.hero.shadow.map = null;
      await loadEnvironment(renderer, scene);
      if (arena) { scene.remove(arena.group); arena.dispose(); arena = null; }
      if (mallData) {
        const vis = mall?.stats().floors ? mallFloors : [];
        if (mall) { scene.remove(mall.group); mall.dispose(); mall = null; }
        const fresh = await buildMallLevel(mallData, renderer.capabilities.getMaxAnisotropy());
        if (mine !== epoch) { fresh.dispose(); return; }
        mall = fresh; scene.add(fresh.group); fresh.setVisibleFloors(vis.length ? vis : mallFloors);
      } else {
        const fresh = await buildArena();
        if (mine !== epoch) { fresh.dispose(); return; }
        arena = fresh; scene.add(fresh.group);
      }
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
    async buildLevel(level) {
      const next = await buildMallLevel(level, renderer.capabilities.getMaxAnisotropy());
      if (arena) { scene.remove(arena.group); arena.dispose(); arena = null; }
      if (mall) { scene.remove(mall.group); mall.dispose(); }
      mall = next; mallData = level;
      scene.add(next.group);
      scene.background = new THREE.Color(0xdbe7f3);
      lighting.setMallMode(level.bounds);
      post.setMall(true);
      mallFloors = level.activeFloors.slice(0, 1);
      next.setVisibleFloors(mallFloors);
      hemiBase.copy(lighting.hemi.color);
    },
    setVisibleFloors(floors) { mallFloors = floors; mall?.setVisibleFloors(floors); },
    setCabs(c) { mall?.setCabs(c); },
    setGates(o) { mall?.setGates(o); },
    setItems(i) { mall?.setItems(i); },
    get level() { return mall; },
    get visibleFloors() { return mall ? mallFloors : []; },
    setCamera(p) { viewer = { x: p.x, y: p.y, z: p.z }; mall?.setViewer(p.x, p.y, p.z); rig.set(p); },
    render(dt) {
      if (lost) return;
      if (mall) {
        mall.update(dt);
        const fl = mall.zoneInfoAt(floorOf(viewer.y), viewer.x, viewer.z);
        hemiTarget.set(fl.tint);
        lighting.hemi.color.lerp(hemiTarget, Math.min(1, dt * 2));
        lighting.hemi.intensity += (0.7 * fl.ambient - lighting.hemi.intensity) * Math.min(1, dt * 2);
        lighting.followSun(viewer.x, viewer.z);
      }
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
