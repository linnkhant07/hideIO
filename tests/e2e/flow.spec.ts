import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const OUT = path.join(import.meta.dirname, "out");
fs.mkdirSync(OUT, { recursive: true });

type Dbg = { forceLock(): void; eliminateMe(): void; endRound(win: boolean): void; openPause(): void };
type Hideio = { ready: boolean; menuOpen: boolean; error: string | null; session: { paused: boolean; roundOver: boolean; fastForward(s: number): void; world: { players: { id: string; alive: boolean }[] } | null; debug: Dbg | null } | null };
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const dbg = (page: Page, fn: "forceLock" | "eliminateMe" | "openPause") => page.evaluate((f) => (window as unknown as { __hideio: Hideio }).__hideio.session!.debug![f](), fn);

// Human flow, headless-safe. Browsers cannot take pointer lock headless, so ?debug=1 exposes session.debug hooks that
// pretend the lock was granted / jail me / end the round, which lets us capture the pause menu, jail view and results screen.
test("human flow: menu, play, pause, jail, results", async ({ page }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  const noise = /GL Driver Message|was preloaded using link preload/;
  page.on("console", (m) => { if (m.type() === "error" && !noise.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

  await page.goto("/?debug=1&seed=7");
  // arena + characters are loaded and rendered behind the menu before anyone clicks
  await page.waitForFunction(() => { const h = (window as unknown as { __hideio: Hideio }).__hideio; return h.ready && h.menuOpen; }, null, { timeout: 90_000 });
  await expect(page.locator(".card[data-mode]")).toHaveCount(7);
  await page.waitForTimeout(1200);
  await shot(page, "flow-1-menu");

  await page.locator('.card[data-mode="teams"]').click();
  await expect(page.getByText("Click to play")).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => (window as unknown as { __hideio: Hideio }).__hideio.session!.paused)).toBe(true); // nothing runs before the lock
  await shot(page, "flow-2-click-to-play");

  await dbg(page, "forceLock");
  await page.waitForFunction(() => !(window as unknown as { __hideio: Hideio }).__hideio.session!.paused, null, { timeout: 15_000 }); // 3-2-1 finished
  await page.waitForTimeout(800);
  await shot(page, "flow-3-play");

  await dbg(page, "openPause");
  await expect(page.locator(".screen.in .pausebox")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __hideio: Hideio }).__hideio.session!.paused)).toBe(true);
  await page.waitForTimeout(1200);
  await shot(page, "flow-4-pause");
  await page.getByRole("button", { name: /Resume/ }).click();
  await page.waitForFunction(() => !(window as unknown as { __hideio: Hideio }).__hideio.session!.paused, null, { timeout: 5_000 });

  await dbg(page, "eliminateMe");
  await page.waitForTimeout(2500); // reaction orbit finishes, spectating a survivor from inside the arena
  await shot(page, "flow-5-jailed-spectate");
  expect(await page.evaluate(() => (window as unknown as { __hideio: Hideio }).__hideio.session!.world!.players.find((p) => p.id === "me")!.alive)).toBe(false);

  await page.evaluate(() => (window as unknown as { __hideio: Hideio }).__hideio.session!.debug!.endRound(false));
  await expect(page.locator(".screen.result")).toBeVisible({ timeout: 40_000 });
  await page.waitForTimeout(2000);
  await shot(page, "flow-6-results");

  expect(await page.evaluate(() => (window as unknown as { __hideio: Hideio }).__hideio.error)).toBeNull();
  expect(problems).toEqual([]);
});
