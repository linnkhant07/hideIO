// Dev page: /src/client/render/harness.html?debug=1 — arena with a free-fly camera and a quality dropdown.
import { createRender, type RenderExtras } from "./index";

const VIEWS: Record<string, [number, number, number, number, number]> = {
  // x, y, z, yaw, pitch   (yaw 0 looks -z; -PI/2 looks +x)
  corridor: [-20.5, 1.55, -3.5, -Math.PI / 2, -0.02],
  open: [-1.5, 1.55, 14.5, 0.1, -0.05],
  floorWide: [-19, 1.55, 14, -0.85, -0.12],
  jail: [14, 1.55, -4.5, -0.55, -0.05],
  jailInside: [18, 1.55, -9.75, 0.5, -0.04],
  shelf: [-13, 1.5, -3.2, 0.0, -0.1],
  shelfSide: [-9.6, 1.5, -3.2, 0.45, -0.12],
  shop: [-12, 1.55, -9.5, 0.3, 0.02],
  checkout: [0, 1.6, 10.5, 1.3, -0.25],
  pillar: [10, 1.55, 15, 0.45, 0.0],
};

const canvas = document.getElementById("c") as HTMLCanvasElement;
const render = createRender() as RenderExtras;
const pose = { x: 0, y: 1.55, z: 0, yaw: 0, pitch: 0 };
const setView = (n: string) => { const v = VIEWS[n]; [pose.x, pose.y, pose.z, pose.yaw, pose.pitch] = v; };
setView("corridor");

const ui = document.getElementById("views")!;
for (const n of Object.keys(VIEWS)) { const b = document.createElement("button"); b.textContent = n; b.onclick = () => setView(n); ui.appendChild(b); }
(document.getElementById("q") as HTMLSelectElement).onchange = (e) => render.setQuality((e.target as HTMLSelectElement).value as "low" | "med" | "high");
(document.getElementById("rm") as HTMLInputElement).onchange = (e) => render.setReduceMotion((e.target as HTMLInputElement).checked);

const keys = new Set<string>();
addEventListener("keydown", (e) => keys.add(e.code)); addEventListener("keyup", (e) => keys.delete(e.code));
let drag = false;
canvas.addEventListener("pointerdown", () => { drag = true; }); addEventListener("pointerup", () => { drag = false; });
addEventListener("pointermove", (e) => { if (!drag) return; pose.yaw -= e.movementX * 0.003; pose.pitch = Math.max(-1.4, Math.min(1.4, pose.pitch - e.movementY * 0.003)); });
addEventListener("resize", () => render.resize());

async function main() {
  await render.init(canvas);
  await render.buildArena("ffa");
  const w = window as unknown as Record<string, unknown>;
  let last = performance.now();
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const sp = (keys.has("ShiftLeft") ? 10 : 4) * dt, fx = -Math.sin(pose.yaw), fz = -Math.cos(pose.yaw);
    const k = (c: string) => (keys.has(c) ? 1 : 0);
    pose.x += (fx * (k("KeyW") - k("KeyS")) + Math.cos(pose.yaw) * (k("KeyD") - k("KeyA"))) * sp;
    pose.z += (fz * (k("KeyW") - k("KeyS")) - Math.sin(pose.yaw) * (k("KeyD") - k("KeyA"))) * sp;
    pose.y += (k("KeyE") - k("KeyQ")) * sp;
    render.setCamera({ ...pose, lookBack: false, offset: { x: 0, y: 0, roll: 0 } });
    render.render(dt);
  };
  requestAnimationFrame(frame);
  w.__harness = {
    ready: true, VIEWS, scene: render.scene, render,
    setView, setPose: (x: number, y: number, z: number, yaw: number, pitch: number) => Object.assign(pose, { x, y, z, yaw, pitch }),
    setQuality: (q: "low" | "med" | "high") => render.setQuality(q),
    stats: () => ({ ...render.stats }), verify: () => render.verifyFootprints(),
    info: () => ({ geometries: render.renderer.info.memory.geometries, textures: render.renderer.info.memory.textures, programs: render.renderer.info.programs?.length }),
  };
}
main();
