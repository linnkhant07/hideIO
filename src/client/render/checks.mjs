// Dev check for render + characters (needs `npx vite --port 5211` running).
//   node src/client/render/checks.mjs <outDir> [baseUrl=http://localhost:5211] [glbDir]
// Covers: arena rebuild memory (5x, must not grow), WebGL context loss + restore, views screenshots,
// Hangul name tag, run-gait timing and meshopt-optimised GLB loading (if glbDir given).
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const out = process.argv[2] ?? "./render-check";
const base = process.argv[3] ?? "http://localhost:5211";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const results = [];
const check = (name, ok, detail = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${detail}`); };
const errors = [];
const wire = (page) => {
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
};

// ---------- render harness ----------
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  wire(page);
  await page.goto(`${base}/src/client/render/harness.html?debug=1`);
  await page.waitForFunction(() => window.__harness?.ready, null, { timeout: 90000 });
  const mem = () => page.evaluate(() => { const i = window.__harness.render.renderer.info.memory; return { g: i.geometries, t: i.textures }; });
  const frames = (n) => page.evaluate((k) => new Promise((r) => { let i = 0; const f = () => (++i >= k ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
  const rebuild = () => page.evaluate(async () => { await window.__harness.render.buildArena("ffa"); });
  await frames(5);
  await rebuild(); await frames(5);
  const base0 = await mem();
  const series = [base0];
  for (let i = 0; i < 5; i++) { await rebuild(); await frames(3); series.push(await mem()); }
  const growth = series[5].g - base0.g + series[5].t - base0.t;
  check("arena rebuild x5: geometries/textures do not grow", growth <= 0, JSON.stringify(series));

  for (const v of ["corridor", "open", "shelf", "jailInside", "jail", "shop"]) {
    await page.evaluate((n) => window.__harness.setView(n), v); await frames(4);
    await page.screenshot({ path: `${out}/view-${v}.png` });
  }
  const fp = await page.evaluate(() => window.__harness.verify());
  const bad = fp.filter((f) => f.maxDev > 0.1);
  check("footprints within 0.1 m", bad.length === 0, `${bad.length} bad of ${fp.length}`);

  // context loss / restore
  await page.evaluate(() => {
    const w = window; w.__ctx = { events: [] };
    const r = w.__harness.render;
    r.onContextChange((l) => w.__ctx.events.push(l ? "lost" : "restored"));
    w.__ctx.ext = r.renderer.getContext().getExtension("WEBGL_lose_context");
  });
  const hasExt = await page.evaluate(() => !!window.__ctx.ext);
  if (!hasExt) check("context loss", false, "WEBGL_lose_context unavailable");
  else {
    await page.evaluate(() => window.__ctx.ext.loseContext());
    await frames(5);
    const lostFlag = await page.evaluate(() => window.__harness.render.contextLost);
    check("context lost flag set, render no-op (no throw)", lostFlag === true);
    await page.evaluate(() => window.__ctx.ext.restoreContext());
    await page.waitForFunction(() => window.__harness.render.contextLost === false, null, { timeout: 60000 });
    await frames(6);
    const ev = await page.evaluate(() => window.__ctx.events);
    check("lost then restored events fired", ev.join() === "lost,restored", ev.join());
    await page.evaluate(() => window.__harness.setView("corridor")); await frames(5);
    await page.screenshot({ path: `${out}/after-restore.png` });
    const px = await page.evaluate(() => { const c = document.getElementById("c"); const t = document.createElement("canvas"); t.width = 64; t.height = 36; const g = t.getContext("2d"); g.drawImage(c, 0, 0, 64, 36); const d = g.getImageData(0, 0, 64, 36).data; let s = 0, s2 = 0; for (let i = 0; i < d.length; i += 4) { const l = d[i] + d[i + 1] + d[i + 2]; s += l; s2 += l * l; } const n = d.length / 4; return { mean: s / n, sd: Math.sqrt(s2 / n - (s / n) ** 2) }; });
    check("frame after restore is not blank", px.mean > 30 && px.sd > 15, JSON.stringify(px));
    const m2 = await mem();
    check("memory after restore sane", m2.g < base0.g * 1.5 + 20, JSON.stringify(m2));
  }
  await page.close();
}

// ---------- characters harness ----------
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  wire(page);
  await page.goto(`${base}/src/client/characters/harness.html?manual=1`);
  await page.waitForFunction(() => window.__h, null, { timeout: 30000 });
  await page.evaluate(() => window.__h.ready);
  // hangul tag
  await page.evaluate(async () => {
    const h = window.__h;
    h.views[0].name = "유재석"; h.views[1].name = "김종국";
    await document.fonts.load("bold 34px Jua", "유재석김종국");
    h.chars.sync([], 0); // drop everyone so tags rebuild with the new names
    h.advance(0.2);
    h.advance(0.1);
  });
  await page.evaluate(() => { const h = window.__h; h.single(-1); h.setLayout("row"); h.faceYaw(0); h.cam("back8"); h.advance(0.5); });
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.__h.advance(0.2); window.__h.ui(false); window.__h.draw(); });
  await page.screenshot({ path: `${out}/chars-hangul-tags.png` });
  await page.evaluate(() => { const h = window.__h; h.cam("close"); h.advance(0.1); h.draw(); });
  await page.screenshot({ path: `${out}/chars-hangul-close.png` });
  // run gait: effective clip rate
  const rate = await page.evaluate(() => {
    const h = window.__h; const L = h.chars.stats().loco;
    return { runSpeed: L.runSpeed, walkSpeed: L.walkSpeed };
  });
  console.log("loco", JSON.stringify(rate));
  await page.evaluate(() => { const h = window.__h; h.faceYaw(0); h.setState("run"); h.setSpeed(6.4); h.advance(1); h.cam("close"); h.advance(0.2); h.draw(); });
  await page.screenshot({ path: `${out}/chars-run-6.4.png` });
  // hidden toggling: hide and unhide any id, shadow still cast
  await page.evaluate(() => { const h = window.__h; h.setState("idle"); h.setSpeed(0); h.advance(0.3); h.setHidden(4, true); h.cam("iso"); h.advance(0.2); h.draw(); });
  await page.screenshot({ path: `${out}/chars-hidden-4.png` });
  const unhid = await page.evaluate(() => { const h = window.__h; h.setHidden(4, false); h.advance(0.1); return true; });
  check("setHidden(any id) true/false does not throw", unhid);
  await page.evaluate(() => { const h = window.__h; h.draw(); });
  await page.screenshot({ path: `${out}/chars-unhidden-4.png` });
  // churn: create/destroy characters, memory must not grow
  const churn = await page.evaluate(() => {
    const h = window.__h; const m = () => { const i = h.renderer.info.memory; return i.geometries + i.textures; };
    h.advance(0.1); h.draw(); const before = m();
    for (let k = 0; k < 6; k++) { const keep = h.views.splice(0, 5); h.chars.sync(h.views, 1 / 60); h.draw(); h.views.unshift(...keep); h.chars.sync(h.views, 1 / 60); h.draw(); }
    h.draw();
    return { before, after: m() };
  });
  check("character churn: geometries+textures do not grow", churn.after <= churn.before + 4, JSON.stringify(churn));
  await page.close();
}

// ---------- meshopt-optimised assets ----------
const glbDir = process.argv[4];
if (glbDir) {
  const page = await browser.newPage();
  wire(page);
  await page.goto(`${base}/src/client/characters/harness.html?manual=1`);
  await page.waitForFunction(() => window.__h, null, { timeout: 30000 });
  const r = await page.evaluate(async (dir) => {
    const mod = await import("/src/client/characters/characterFactory.ts");
    const assets = await mod.loadCastAssets(dir);
    return { models: assets.models.size, clips: assets.clips.size };
  }, glbDir);
  check("loadCastAssets on optimised GLBs", r.models === 8 && r.clips > 10, JSON.stringify(r));
  await page.close();
}

check("no console/page errors", errors.filter((e) => !/ReadPixels|GPU stall|swiftshader/i.test(e)).length === 0, errors.slice(0, 4).join(" | "));
await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
