import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const OUT = path.join(import.meta.dirname, "out");
fs.mkdirSync(OUT, { recursive: true });

type Hideio = { ready: boolean; error: string | null; session: { fastForward(s: number): void; world: { time: number; players: { alive: boolean }[] } | null } | null };
const hideio = (page: Page) => page.evaluate(() => (window as unknown as { __hideio: Hideio }).__hideio.ready);

test("arena renders a non-blank frame (?debug=1&seed=1&autoplay=1)", async ({ page }) => {
  const problems: string[] = [];
  // SwiftShader ReadPixels stall notes (from our own readback check) and font preloads unused by the stub UI are expected noise
  const noise = /GL Driver Message|was preloaded using link preload/;
  page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !noise.test(m.text())) problems.push(`${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

  await page.goto("/?debug=1&seed=1&autoplay=1");
  await page.waitForFunction(() => (window as unknown as { __hideio: Hideio }).__hideio.ready || (window as unknown as { __hideio: Hideio }).__hideio.error, null, { timeout: 60_000 });
  expect(await hideio(page)).toBe(true);

  const shots: Buffer[] = [];
  for (const [name, advance] of [["start", 0], ["t10s", 10], ["t40s", 30]] as const) {
    await page.evaluate((s) => (window as unknown as { __hideio: Hideio }).__hideio.session!.fastForward(s), advance);
    await page.waitForTimeout(600); // let a couple of frames present
    const buf = await page.locator("canvas").first().screenshot({ path: path.join(OUT, `arena-${name}.png`) });
    shots.push(buf);
    expect(buf.length, `${name} png size`).toBeGreaterThan(8_000);
  }
  // frames differ => sim is advancing and being rendered
  expect(shots[0].equals(shots[2])).toBe(false);

  // pixel variety check on the live canvas (debug mode keeps the drawing buffer readable)
  const distinct = await page.evaluate(() => {
    const c = document.querySelector("canvas")!; const t = document.createElement("canvas"); t.width = 64; t.height = 36;
    const g = t.getContext("2d")!; g.drawImage(c, 0, 0, 64, 36); const d = g.getImageData(0, 0, 64, 36).data;
    const set = new Set<number>(); for (let i = 0; i < d.length; i += 4) set.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4));
    return set.size;
  });
  expect(distinct).toBeGreaterThan(8);
  expect(problems).toEqual([]);
});
