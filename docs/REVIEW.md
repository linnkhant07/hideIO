# hideIO Milestone 1: senior engineer review

Reviewer scope: working tree as of this review (no source edited). Spec: `docs/PRODUCT.md` sections 2, 4, 6.
Everything marked VERIFIED was run or measured here; UNVERIFIED could not be checked in this environment.

## Verdict: SHIP-AFTER-FIXES

The slice is strong: the sim is clean and deterministic, the three code owners' modules compose through the frozen `api.ts`, the arena and characters look like a show set (not a tech demo), the menu is polished, and all automated gates are green. But the Definition of Done is **not met today**, and there are three BLOCKERs that a player would hit in the first minutes: the back-warning arrow points to the wrong side, spectating puts the camera inside the spectated character's head, and bots can wedge permanently (jail corner, teams mode times out in 3 of 12 seeds). Fix the 3 blockers and the 6 top MAJORs below (all small, mostly 1 to 20 lines each) and this is shippable as M1.

## Tool results

| Command | Result |
|---|---|
| `npx tsc --noEmit` | PASS, 0 errors |
| `npx vitest run` | PASS, 6 files, 60 tests (determinism, movement, dodge, stamina, tear/struggle, warning, bot stats, all 7 modes finish, juice) |
| `npm run build` | PASS but **1 warning**: Vite "chunk larger than 500 kB" (`index-*.js` 1,133 kB, 387 kB gzip). DoD says zero warnings. |
| `npx knip` | 5 unused files, 1 unused devDep, 13 unused exports, 7 unused types (triage below). FAIL against "knip clean". |
| `npx playwright test` | 2 passed (51 s and 66 s). Screenshots looked at: `arena-start`, `arena-t10s`, `arena-t40s`, `flow-1-menu`, `flow-4-moved`. Note `flow.spec.ts` has **no assertions** (cannot fail). |
| Extra: 7-mode smoke (ad hoc, not in repo) | `?autoplay=1&mode=X&seed=5`, `fastForward(180)`, 1.2 s of real rendering each: all 7 modes finish, **console clean (no errors/warnings except SwiftShader ReadPixels noise)**. Sim-only, so this is weaker than the DoD's 3-minute real-time run. |
| Extra: sim CPU | 0.09 ms/step average, 2.2 ms worst, 10 bots (zombie mode, tsx). Per-frame garbage in `hasLOS` is real but not a CPU problem. |
| Extra: draw calls / tris (debug overlay, High, SwiftShader) | 86 to 93 calls, 291 to 292k tris. V2 PASS (<=300 / <=600k). fps shown (10 to 16) is SwiftShader and meaningless. |
| Extra: `tools/optimize-assets.mjs` on a copy of `public/assets/characters` | Runs, 9 of 9 optimised, 5.8 MB to 2.4 MB (WebP fallback, no `toktx`). See M6: output is not loadable by the game as written. |

### knip triage

| Item | Real or false positive | Action |
|---|---|---|
| `characters/harness.ts`, `render/harness.ts`, `ui/harness.ts` | Entry points of dev `harness.html` pages; but PRODUCT 4 says `main.ts` registers them via dynamic import and nobody did. | Add the router line or declare them in a `knip.json` `entry`. Right now they are reachable only by typing the URL. |
| `tools/optimize-assets.mjs`, `characters/tools/buildCast.mjs` | False positive (CLI tools) | Add to knip `entry`. |
| `@gltf-transform/cli` | False positive (invoked via `.bin`) | Keep; but `buildCast.mjs` imports `@gltf-transform/core` and `/functions`, which are **unlisted deps** (only present transitively). Add them to devDependencies. |
| `MAX_VOICES`, `CEILING_DB`, `HEARTBEAT_RANGE`, `MIN_GAP_MS`, `WARN_L1_DIST`, `WARN_L2_DIST`, `DEFAULT_SETTINGS`, `sanitizeSettings`, `SIGNS`, `makeLookTexture` | Real, harmless: remove `export` | Drop the keyword. |
| `heartbeatBpm`, `heartbeatGain`, `warnLevelFor` | Real dead code (only used internally or nowhere) | Un-export or add the unit tests that justify exporting. |
| Types `Music`, `CamOffset`, `CaptionTone`, `PlayerStats`, `Dropped`, `GameEventType` | Real | Un-export. |
| `RenderExtras` | Real and revealing: it exists so callers can cast `createRender()`, but `session.ts` casts to ad-hoc inline types instead (see m13). | Use it or delete it. |
| Not flagged by knip but dead | `ui.showPause`, `ui.openSettings`, `ui.hideHud`, `juice.reaction/skipReaction`, `render.setOrbit`, `hud.dodgeUsed` (empty body), `audio createEngine(live=false)` + `music.preview` (only the harness uses them) | See M3, M5. |

## Findings

Severity: BLOCKER = fix before M1 sign-off; MAJOR = fix before M1 sign-off unless PM waives; MINOR = backlog.

### BLOCKER

| # | Where | Evidence | Fix |
|---|---|---|---|
| B1 | `src/client/session.ts:159` (sign from `shared/sim.ts:100`), consumed in `ui/hud.ts:142-146` | **Back-warning arrow is mirrored left/right.** Sim bearing is `yawTo - me.yaw`, positive = threat on the LEFT (documented in `sim.ts:90`). HUD says "+PI/2 = to the right" and places the arrow at `vw/2 + sin(angle)*rx`. Verified numerically: me at origin facing -Z, hostile at (-3, +3) (rear-left) gives `bearing: +2.356`, so the arrow is drawn on the right. The HUD harness only tests `bearing = PI` (dead behind), where mirroring is invisible, and no test covers the sign. This breaks pillar 1 (fair counterplay): the warning sends you the wrong way to turn. | In `buildSnapshot` use `bearing: wrapAngle(viewYawOffset - th.bearing)` (right-positive, view-relative; correct for Q look-behind too). Do the same negation for the `warn` FxEvent in `toFx` (`session.ts:79`), which also ignores `lookBack`. Add a unit test: threat at rear-left must give negative HudView bearing. Update the harness to sweep -PI..PI (it already has the slider). |
| B2 | `session.ts:170-179`, `characters/index.ts:168` (`setHidden`) | **Known issue (a) root cause: not a stuck bot, the spectate camera sits inside the spectated character's head.** When `me` is out, `present()` puts the first-person camera at `EYE=1.55` on `alive[spectateIdx]`, but only `ME`'s body is ever hidden (`setHidden(ME, ...)`). The red "shopfront wall" in `arena-t10s.png` / `arena-t40s.png` is the inside of the spectated bot's hair/hat mesh (same silhouette and the dark brim teeth at the bottom of the frame in both shots, 30 s and a different map position apart). Proof: I patched a scratch copy to also call `setHidden(focus.id, true)` for the spectated player, re-ran `?autoplay=1&seed=1` at 10 s, and the identical frame became a normal corridor view (shelf ends, signage, another bot). Headless sim of the same seed shows that bot moving 20+ m between t=10 s and t=40 s, so it was never stationary. | In `present()` hide the focused player's body whenever the camera is first-person on it, and un-hide the previous focus (track `lastFocusId`). Better and matches spec section 4: spectate with the orbit/third-person rig (`render.setOrbit` exists and is unused). |
| B3 | `shared/bots.ts:84-95` (esp. :86-87, :91-92), `shared/map.ts:22-24` (jail) | **Bots wedge permanently in the jail; teams rounds hang.** Measured over 12 seeds x 7 modes (headless, 400 s cap): worst stationary alive bot ffa 21 s, oneVsAll 28 s, zombie 45 s, spy 41 s, specials 90 s, **teams 215 s**; teams hit the 240 s time limit in 3 of 12 seeds (ffa/zombie/spy/etc never time out). Every worst case is at (15.6, -9.6 to -10.4) = the inside SW corner of the jail beside the 2 m door. Mechanism: bots steer in a straight line (`moveZ=1`, `faceGoal`), random goals (`:92`) include the jail interior, a bot that enters the door then gets goals outside and presses into the inner wall. In teams mode the `drop` branch (`:86-87`) rewrites the goal every frame, so `thinkT` never expires, and two alive bots deadlock each other in the corner through player separation (reproduced: seed 1, `YOU` and `bot1` stuck from t=30 to t>240). This also means a human can free-rip bots that sit in the jail. | (1) Exclude the jail rectangle (+0.6 m margin) from random goals unless carrying a tag; (2) add a stuck detector in `botInput` (moved < 0.3 m in 1.5 s while `moveZ>0` => reroll goal and force `thinkT=4`); (3) route goals that lie inside the jail via the door waypoint `(jx, jz+3.6)`; (4) in the `drop` branch only re-aim if `thinkT<=0`, and let just the nearest teammate chase a given tag. Add a regression test: 12 seeds x 7 modes, assert no alive bot stationary > 5 s and teams ends before the limit in >= 11 of 12. The existing "all modes finish" test uses one seed (11), which is why this passed. |

### MAJOR

| # | Where | Evidence | Fix |
|---|---|---|---|
| M1 | `session.ts:192-198`, `render/index.ts:64-68`, `render/textures.ts:27-31` | **Play-again / restart race.** `endRound` calls `startRound()` (replaces `world`, `paused` still false from the previous round) then `await beginPlay()` which awaits `buildArena()`. The raf loop keeps stepping the new world during that await (first `warmFonts()` waits up to 400 ms, then textures are generated). Meanwhile `arena.dispose()` already ran, so frames render with no arena. Player sees an empty pastel void while bots already hunt, before "Click to play" / the 3-2-1. | Set `paused = true` at the top of `startRound`; clear it only after lock + intro. Build the new arena before disposing the old one (swap), or keep the arena between rounds of the same mode (it is mode-independent in M1). |
| M2 | `session.ts:220-226` | **Esc during the 3-2-1 intro unpauses behind the pause overlay.** `paused=true; intro().then(()=>{paused=false})` ignores that lock may have been lost meanwhile. Result: overlay says "Paused", pointer is unlocked, round runs, player stands still and gets ripped. Also re-locking mid-intro sets `paused=false` early. | `.then(() => { if (input.locked) paused = false; })` and have the lock-regain path wait for `introDone`. |
| M3 | `session.ts:254-261`, `ui/menus.ts:235-260`, `ui/index.ts:54-57` | **Pause menu, in-round settings and "quit to menu" exist but are never wired.** Session shows its own inline-styled `div` ("Paused - click to resume", system font, not keyboard-operable, no settings, no way to leave a round except finishing it). `showPause/openSettings/hideHud` have zero callers. PRODUCT 3.IN.6 lists pause; U2 wants keyboard navigation. | On `pointerlockchange` unlock mid-round call `ui.showPause()` (it already handles Esc/resume/settings/quit); on "menu" call `ui.hideHud()` + `menuAndPlay()`. Delete `makeOverlay`. |
| M4 | `render/renderer.ts`, `render/index.ts` (no `webglcontextlost` anywhere: `grep` empty) | DoD "context-loss handled without crash": FAIL. On a real GPU (driver reset, tab backgrounding on low-memory laptops) the canvas goes black and the game keeps simulating; three's composer targets are not rebuilt. | Listen on the canvas: `webglcontextlost` => `preventDefault()`, pause session and show an overlay; `webglcontextrestored` => rebuild composer/PMREM/arena (or just reload with a message). |
| M5 | `juice/index.ts:70-71` (unused `reaction()`), `render/index.ts:84` (`setOrbit` unused), `session.ts:189`, `session.ts:211-216` | **Elimination reaction (1.2 s orbit shot) and final-rip slow-mo are never visible.** Only the slow-mo time scale is consumed, and `endRound()` opens the results screen in the same frame the sim reaches `over`, with the sim already stopped, so the "slow-mo on the last rip" cannot be seen. No lobby/menu backdrop either (canvas is blank until the menu closes; menu background is CSS gradient only, `flow-1-menu.png`). PRODUCT 3.IN.4 and 4 (orbit for reaction, spectate, lobby, results). | In `present()`: when `juice.reaction().active` call `render.setOrbit({x,z,radius:2.6,height:1.6,angle:t*1.5})` else `setOrbit(null)`; delay `endRound()` by `REACTION_DURATION` while still stepping presentation (not the sim); render the arena behind the menu with a slow orbit. |
| M6 | `characters/characterFactory.ts:45` (plain `GLTFLoader`), `tools/optimize-assets.mjs:40-43` | **Assets are not optimised, and the optimiser's output cannot be loaded.** Shipped GLBs are raw (`anims.glb` 1.0 MB, 8 bodies 0.22 to 0.27 MB). V3 requires meshopt + KTX2. I ran the tool on a copy: it works (5.8 MB to 2.4 MB) but emits `EXT_meshopt_compression` + WebP, and the game's `GLTFLoader` has no `MeshoptDecoder`, so the optimised files would fail to load. The tool also writes to `<dir>/optimized/` inside `public/`, which would ship both copies. Its `join/flatten/simplify` defaults can rename or merge nodes the code looks up by name (`Body`, `chest`, `head`, `footl`). Known issue (d): tested, runs, not integrated. | `loader.setMeshoptDecoder(MeshoptDecoder)` (three examples) and, if KTX2 is wanted, `KTX2Loader`. Run the tool with `--no-instance --no-join --no-flatten` equivalents (`--simplify false --join false --flatten false`), write to a git-ignored dir, then replace the files. Re-run the e2e. Net saving is only ~3 MB so this can legitimately be deferred if the PM waives V3, but then say so. |
| M7 | `CREDITS.md` ("Models" and "Textures/HDRI" are still `(stub: ...)`) | DoD: every asset listed in `CREDITS.md` with URL + licence. The data exists only in `public/assets/*/SOURCES.md` (KayKit Adventurers 1.0, CC0; Poly Haven Colorful Studio, CC0). Everything actually shipped is CC0 or OFL (fonts have licence texts) and no Mixamo/CC-BY is present, so this is a documentation gap, not a licence problem. Provenance of the KayKit zip and HDR download is UNVERIFIED (I did not re-download). | Copy the two entries into `CREDITS.md` with URLs; note the derived-file modifications (merged, stripped, 512 px HDR) and the SIL OFL subset note. |
| M8 | `input.ts:28,32,34`, `session.ts:219` | `onKeyDown` calls `preventDefault()` on **every** Space press at window level from construction (menus included) and latches `dodge/struggle/spaceCount` while the menu is open. (a) Space on a focused menu button/checkbox/slider may not activate it in some browsers (UNVERIFIED which; Firefox cancels keyboard activation when keydown is prevented). (b) A Space pressed to pick a card in the menu leaves `dodgeLatch=true` so the first sim step after GO fires a dodge, and bumps `spaceCount` so spectate may jump on first elimination. | Only prevent default while `locked`; add `input.reset()` (clear latches, keys, `seenSpace`) called from `startRound`. |
| M9 | `tests/e2e/flow.spec.ts`, `tests/e2e/screenshot.spec.ts`, `main.ts:29-30` | Test gaps against the DoD: (1) no 7-mode, 3-minute console-clean smoke (I ran a sim-only version ad hoc: clean); (2) `flow.spec.ts` asserts nothing and `errors` is only logged; (3) `verifyFootprints()` (arena boxes within 0.1 m of collision boxes, required by WP-Graphics) is never called by any test and `render` is not reachable from `window.__hideio`; (4) screenshot set misses jail, rip moment, results (headless cannot take pointer lock, so the human flow stops at "Click to play", `flow-4-moved.png`); (5) **known issue (f)**: `ready` is set after `session.start()` resolves, which for humans means "menu closed and arena built", and in autoplay it can precede `characters.ready` (async GLB load, never awaited by `start()`), so screenshots can capture an empty arena. | Expose `__hideio.render` and `__hideio.characters` in `?debug=1`; `start()` should `await characters.ready` (with a visible error on failure); add `ready` (first frame) vs `menuOpen` states; add a spec that loops the 7 modes with `fastForward(180)` and asserts empty `problems`; add `?autoplay=1&forceEliminate=me` style hook to capture jail, rip and results; give `flow.spec.ts` real `expect`s. |
| M10 | `ui/styles.css:47-49` (+ `render/debugOverlay.ts:12`) | **Known issue (b), root cause.** `.role` is capped at `max-width: 520u` and the chip is a `border-radius: 999u` pill. The jailed line "You're out - jailed. Spectating (Space: next player)" (`session.ts:128`, ~55 chars at 24u) wraps to two lines inside a pill sized for one, so the second line overflows the rounded ends (`arena-t10s.png`). Separately, under `?debug=1` the fps overlay (`position:fixed; left:8px; top:8px; z-index:50`) sits on top of the same corner and hides the chip text in every e2e screenshot (`arena-start.png` shows only "...ack!"). U4 forbids overlap. | `.role{max-width:calc(var(--u)*760)} .role .chip{border-radius:calc(var(--u)*30); line-height:1.15; white-space:normal}`; shorten the strings (e.g. "OUT - Space: next player"); move the debug overlay to bottom-right. Retest at 1366x768 and 21:9 (not done here). |

### MINOR

| # | Where | Evidence | Fix |
|---|---|---|---|
| m1 | `render/arena.ts:388` | Bug swallowed by a comment: `// small items: ... im.name = "stock";` the `im.name` assignment is inside the comment, so instanced stock meshes are unnamed. | Move the comment after the statement. |
| m2 | `render/arena.ts:402-412` | `dispose()` skips `InstancedMesh.dispose()` (3 meshes), so their instance buffers leak on every restart. Small, but it compounds with M1 rebuilds. | `group.traverse(o => (o as InstancedMesh).isInstancedMesh && o.dispose())`. |
| m3 | `characters/index.ts:70-81`, `characterFactory.ts:306-311` | `destroy`/`rig.dispose` never call `body.skeleton.dispose()` (bone texture per clone). Only matters when ids churn; today ids are stable across rounds. | Add skeleton dispose. |
| m4 | `characters/index.ts:108` | Protected-state emissive pulse (`sin(frame*0.35)` = ~3.3 Hz at 60 fps) ignores the reduce-flashes toggle and sits at the WCAG 3 Hz threshold. Every other flash path honours it. | Gate on `getSettings().reduceFlashes` (inject via `createCharacters` options) or use a steady glow. |
| m5 | `session.ts:105,223,234` vs `api.ts` | Frozen contract is bypassed: session calls undeclared optional `ui.onEvent`, `ui.intro`, `render.setReduceMotion` through inline casts. If a module renames one, the feature silently disappears (the kill feed and all HUD flashes depend on `ui.onEvent`). `RenderExtras` exists but is unused. | Get PM approval to add them to `api.ts` (optional members), delete the casts. |
| m6 | `session.ts:207-213` | Hitstop (scale 0) also stops `input.sample()`, contradicting "never skips input sampling" (PRODUCT 5, `hitstop.ts:1`). `dodge/struggle` are latched so they survive; a quick E tap and Shift-tap timing do not. | Sample input every raw frame into a one-slot buffer, consume on the next fixed step. |
| m7 | `render/environment.ts:6`, `index.html:8-9`, `ui/styles.css:1-2` | Absolute `/assets/...` URLs; `characters` uses `BASE_URL`. Breaks if deployed under a sub-path (itch.io, GitHub Pages). | Use `import.meta.env.BASE_URL` everywhere. |
| m8 | `session.ts:219,234-235,238`, `ui/index.ts:28`, `juice/index.ts:29-30`, `audio/index.ts:36,50-51` | Listener and subscription leaks: `resize`, settings subscriptions, juice skip handlers, audio visibility handler are never removed; `session.dispose()` does not dispose modules. Harmless in prod, bites HMR/tests. | Collect unsubscribers; call module `dispose()`. |
| m9 | `audio/index.ts:35` | If the first `ctx.resume()` rejects, `music.start()` never runs and later `unlock()` calls only `resume()`. | Call `music.start()` in the resume path too (it is idempotent). |
| m10 | `audio/audioEngine.ts:19`, A2 | Peak -3 dBFS: engine design is right (limiter + -4.5 dB ceiling) but the only check is a manual `peakTest()` in `ui/harness.ts:78`; nothing automated. Not run here (cannot run a page-only OfflineAudioContext meaningfully in this review; UNVERIFIED). | Move `peakTest` into a Playwright spec that asserts `dbfs <= -3`. |
| m11 | `shared/map.ts:30-39` (+ `sim.ts:227-234`) | `hasLOS` allocates 5 arrays per box per call (~150 per call, ~100 calls per step). CPU cost measured negligible (0.09 ms/step) but it is steady young-gen garbage on the main thread. | Unroll the 4 slab tests. |
| m12 | `characters/animator.ts:126,222` | `Object.keys(...)` allocates twice per character per frame plus `targets()` object. 10 chars x 60 Hz. Minor GC. | Use a constant `KEYS` array. |
| m13 | `session.ts:35,64,141-162` | `buildSnapshot` + `inputsFor` allocate ~40 objects per frame/step. Same class as m11/m12. | Reuse pooled `PlayerView`s. |
| m14 | `shared/sim.ts:110` | Jail slot index = count of dead players, not slot occupancy; after a teams revive two prisoners can share a slot. | Track an occupied-slot set. |
| m15 | Balance (headless 12 seeds, bots only; UNVERIFIED with humans) | `oneSided`: all 12 seeds end 24-57 s into a 150 s round, the "hiders survive" win never happens. `zombie`: parent ripped in 5-102 s (median ~30 s of 180). | Tune `T.botSightRange`/ripTime or give the parent a head start; revisit after human playtests. |
| m16 | `ui/menus.ts:160`, `input.ts:1-4,32` | Discoverability: menu says Space = juke, but while being ripped Space is a *struggle* and only Shift-tap can dodge; not mentioned anywhere. | Add to the "How to play" card and the first-grab hint. |
| m17 | `main.ts:29-33`, `characters/index.ts:47` | Failures are console-only: no WebGL support, GLB load failure (characters silently absent), `buildArena` rejection inside `void endRound()` (unhandled rejection). | Show an error overlay; `.catch` in `endRound`. |
| m18 | `render/textures.ts:27-31` | `warmFonts` gives the fonts only 400 ms; a slow load bakes fallback-font neon signs into the arena for the whole session (no redraw, unlike tag textures). | Await fonts with a longer cap, or redraw sign atlas on `document.fonts.ready`. |
| m19 | `render/renderer.ts:16` | `PCFShadowMap` instead of spec's `PCFSoftShadowMap`: correct, three r187 removed PCFSoft (`WebGLShadowMap.js:99-101` warns). Spec text should be updated. | PM docs fix. |
| m20 | `render/postfx.ts:44-46`, `quality.ts` | Low preset still runs SMAA off but two EffectPass objects exist; fine. UNVERIFIED on a real GPU: N8AO + 2048 shadow + HalfFloat chain at 1080p on an M1 Air (V1). | Needs an on-device pass with `?debug=1` for High and Low. |
| m21 | `session.ts:171-179,194` | Audio listener follows `me`, not the spectated focus; `seenSpace` not reset per round. | Minor polish. |
| m22 | `input.ts:43-47` | No clamp on `movementX/Y`; Chrome occasionally emits one giant delta on lock acquire, which spins the view. | Ignore `|movement| > 300` on the first event after lock. |

## Known issues from the lead: verdicts

| | Verdict |
|---|---|
| (a) bot stuck at shopfront wall for 30+ s | **Not a bot and not shopfront collision.** Spectate camera inside the spectated bot's head (B2). Confirmed by patched scratch run. Separately found real bot wedging in the jail (B3). |
| (b) role chip clipped | Confirmed, root cause in M10 (max-width + pill radius + long string; debug overlay overlapping). |
| (c) Hangul in tag canvases | **Partly verified.** DOM Hangul renders correctly in both fonts (`flow-1-menu.png`: title, mode names). Both `@font-face` rules report `loaded` with `unicode-range U+0-10FFFF` in the browser, and `tagMesh.ts` redraws after `fonts.load`. But every in-game name is Latin (`session.ts:15`), so a Hangul tag is never rendered in M1; a Hangul tag canvas itself is UNVERIFIED. (I could not read the WOFF2 cmap: no brotli module in this Python.) |
| (d) optimize-assets untested | Tested on a copy: works, but output not consumable (M6). |
| (e) counters/plants lack collision | **Mostly a non-issue.** Checkout counters are built on the shelf `Box`es (same footprint, `arena.ts:149-165`). Plants sit at y >= 2.0 on top of shelves (above head). Shop fronts are <= 0.14 m deep. The only protrusions into walkable space are shopfront awnings/valances (up to 0.65 m out at y 1.66-2.15); a character's head (1.6-1.78 m) clips through them when walking along a wall; the camera at 1.55 m passes under. Cosmetic. No footprint test exists (M9). |
| (f) `ready` only after menu closes | Confirmed (M9). Also races with async character loading. |

## Ownership boundaries

By path, everything sits inside the owning dev's glob; no file outside section 4 exists (`stubs.ts` was deleted; `PLAN.md` untouched; `docs/` contains only PRODUCT.md plus this file). Authorship per dev is UNVERIFIED (single working tree, no per-dev history). Cross-owner coupling worth noting, none a violation:

- `session.ts` (Gameplay) imports `ui/settings.ts`; `juice` and `audio` also import it. `settings.ts` is effectively a shared module owned by UI; PM should bless that.
- `ui/menus.ts` imports `audio/uiSound` (intended decoupling hook, fine).
- `render/*` imports the `shared/game` barrel (fine).
- `api.ts` is byte-compatible with the spec text; the contract is bypassed by duck-typing (m5).
- `shared/game.test.ts` (existing 7-mode tests) was edited only to add the new `Input` fields and explicit seeds; behaviour unchanged.
- `src/shared`: no DOM, no three, no `Math.random`/`Date.now` (grep clean, enforced by a test at `sim.test.ts:230`).

## Definition of Done checklist

| Item | Result | Evidence |
|---|---|---|
| `npm run dev` clean; `npm test` green; build green with zero warnings | **FAIL (minor)** | Dev server runs (used by Playwright), 60/60 tests, tsc strict clean, but Vite emits the >500 kB chunk warning. Fix: `build.rolldownOptions.output.codeSplitting`/`manualChunks` to split `three`, or raise `chunkSizeWarningLimit` with a note. |
| All section 2 criteria verified; perf numbers for High and Low | **UNVERIFIED / PARTIAL** | V2 measured (calls 86-93, tris ~292k at High). V1 fps needs a real GPU. V3: JS 387 kB gzip + 3.8 MB assets, far under 25 MB, but not meshopt/KTX2 (M6). V4 chain order correct in `postfx.ts`; PCFShadowMap per r187. V6 code-evident (`applyQuality`), not exercised live. V7 clean in my 7-mode sim smoke. M1-M6 unit-tested and green. A1-A3 code-reviewed (pooled voices, limiter, caught promises); audio unheard, peak test not automated (m10). U1 PASS, U2 PARTIAL (results/pause not exercised, M3), U3 PARTIAL (m4), U4 UNVERIFIED (only 1280x720 captured; chip overflow M10). |
| Playwright screenshot set (menu, corridor, open floor, jail, rip moment, results), no blank canvases | **FAIL (partial)** | Menu, corridor, open floor present and non-blank. Jail, rip moment, results missing: headless cannot take pointer lock (M9). |
| `src/shared` DOM/three free, no `Math.random`/`Date.now`, determinism test passes | **PASS** | grep + `sim.test.ts:20,230`. Note determinism test covers one seed. |
| Each dev touched only owned files | **PASS (path check)** | See Ownership. |
| `api.ts` unchanged since freeze | **PASS** with m5 caveat | Matches PRODUCT section 4 text. |
| No dead code, knip clean, no commented-out blocks, no leftover stubs | **FAIL** | knip triage above; dead UI methods; m1 swallowed statement; no `stubs.ts`. |
| Every asset CC0/redistributable and in `CREDITS.md` with URL + licence | **FAIL (docs only)** | M7. Licences themselves are fine (KayKit CC0, Poly Haven CC0, Jua/Black Han Sans OFL with texts, audio fully synthesised, arena fully procedural). |
| Assets optimised via gltf-transform; no texture > 2048 px; `public/assets` <= 40 MB | **PARTIAL** | 3.8 MB and procedural textures max 2048 (PASS); not optimised (M6, FAIL). |
| No console errors/warnings in 3-minute round in each of 7 modes (Playwright smoke) | **FAIL as a gate, clean in practice** | No such spec in repo; ad hoc run clean (sim-only, M9). |
| Accessibility toggles functional; settings persist with try/catch | **PASS with notes** | `settings.ts:32-47` try/catch both ways; shake and hitstop zeroed (unit tested), flashes/CSS handled; gap m4. `innerHTML` only on a static string (`menus.ts:163`); player names always via `textContent`, so no XSS path. |
| Resize, tab-hidden pause, pointer-lock loss, context-loss without crash | **FAIL** | Resize PASS (render, UI `--u`, HUD ResizeObserver); tab-hidden PASS (`session.ts:228`); pointer-lock loss PASS but buggy (M2); **context loss absent (M4)**. |
| README/PLAN.md untouched | **PASS** | `git status` shows no change to PLAN.md; no README. |

## What I could not verify

- Real-GPU frame rate, frame pacing and 1% lows (V1), N8AO/bloom cost on integrated graphics, shader behaviour differences from SwiftShader (the postprocessing chain, `HalfFloatType` targets and `PCFShadowMap` all rendered correctly on SwiftShader only).
- Anything audible: loudness, clipping, heartbeat feel, music loop quality, whether the tear/yelp synthesis sounds good. Only code paths and engine graph were reviewed.
- Real pointer-lock play: mouse feel, Q look-behind comfort, the rip/dodge/struggle timing against a human, whether Space activation in menus is blocked (M8a) in Chrome/Safari/Firefox.
- Results screen, pause flow, jail view and rip-moment visuals (not reachable headless).
- Hangul tag canvas rendering in game (c), 1366x768 and 21:9 layouts, Low vs High visual comparison, the 3-minute real-time soak.
- Provenance of downloaded assets (I trust `SOURCES.md`; no re-download).
- Authorship per dev.

## Suggested fix order

1. B1 (one line plus test), B2 (hide focus body; optionally orbit), B3 (goal sanitising + stuck detector + multi-seed test).
2. M2, M1, M3 (all in `session.ts`; wire the existing pause menu and delete the placeholder overlay).
3. M4 (context loss), M10 (role chip), M8 (Space handling), M9 (test gates), M7 (CREDITS).
4. M5 (reaction orbit, menu backdrop) and M6 (asset optimisation) if the PM keeps V3/IN.4 in M1 scope.
5. Minors in the order m1, m2, m4, m5, m7, m17, then the rest.
