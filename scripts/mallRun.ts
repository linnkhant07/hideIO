// Headless bot-only round: `npm run mallrun` (or: node_modules/esbuild/bin/esbuild scripts/mallRun.ts --bundle --platform=node --format=esm | node --input-type=module)
import { botInput, createMallWorld, step, type Input } from "../src/shared/game";

for (const seed of [1, 2, 3]) {
  const t0 = Date.now();
  const names = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, isBot: true }));
  const w = createMallWorld(names, seed);
  const dt = 1 / 30; let steps = 0, maxStall = 0, who = "";
  const pos = new Map(w.players.map((p) => [p.id, { x: p.x, z: p.z, t: 0 }]));
  while (!w.over && steps < 480 * 30 + 10) {
    const inp = new Map<string, Input>();
    for (const p of w.players) if (p.alive) inp.set(p.id, botInput(w, p, dt));
    step(w, inp, dt); steps++;
    for (const p of w.players) {
      const r = pos.get(p.id)!;
      if (!p.alive || Math.hypot(p.x - r.x, p.z - r.z) > 1.5 || p.interacting) { r.x = p.x; r.z = p.z; r.t = 0; } else { r.t += dt; if (r.t > maxStall && w.time > 25) { maxStall = r.t; who = `${p.id} ${p.role} f${p.floor} ${p.x.toFixed(1)},${p.z.toFixed(1)} conn=${p.conn?.id} cab=${p.cab} t=${w.time.toFixed(0)}`; } }
    }
  }
  const m = w.mall!;
  console.log(`seed ${seed}: over=${w.over} t=${w.time.toFixed(0)}s outcome=${m.outcome} digits=${m.digits}/${m.code.length} tagged=${w.players.filter((p) => p.role === "hider" && !p.alive).length} maxStill=${maxStall.toFixed(1)}s missions=${m.missions.map((x) => x.id + ":" + x.status).join(",")} floors=${w.players.map((p) => p.floor).join("")} wall=${Date.now() - t0}ms who=${who}`);
}
