# hideIO Milestone 1: PM acceptance review

Spec: docs/PRODUCT.md sections 2, 3, 6. Evidence: docs/REVIEW.md (pre-fix), plus re-run gates and code greps after fixes landed.
Rule applied: anything needing a real GPU, real pointer-lock play or listening is UNVERIFIED, never PASS.

## Gates re-run (post-fix)

| Gate | Result |
|---|---|
| `npx tsc --noEmit` | PASS, 0 errors |
| `npx vitest run` | PASS, 10 files, 77 tests (was 60) |
| `npm run build` | PASS, but still the Vite ">500 kB chunk" warning (index.js 1,169 kB, 398 kB gzip). DoD says zero warnings. |
| `npx knip` | Not clean: unlisted `playwright` import and `toktx` binary, unresolved import in `render/checks.mjs`, 2 unused exports. Much better than the 28 findings pre-fix. |
| Screenshots | All 9 present (menu, click-to-play, play, pause, jailed-spectate, results, arena-start/t10s/t40s). Headless SwiftShader only (10-13 fps shown, meaningless). |

Fix verification by code: B1 bearing now goes through `bearing.ts` (+ `bearing.test.ts`); B2 `setHidden` swaps focus body in `session.ts:207-208`; B3 12-seed teams test exists (`sim.test.ts:243`); M3 pause menu wired (`showPause`, flow-4 screenshot); M4 `webglcontextlost` handled in `render/index.ts`; M5 orbit reaction wired (`session.ts:221-229`); M10 chip now fits (flow-5); CREDITS.md filled.
Residual concern: `arena-t10s.png` still shows a large red character mesh filling the right edge during spectate. Could be an adjacent bot, could be an incomplete B2 fix. Needs a human look.

## Section 2 criteria

| ID | Verdict | Evidence |
|---|---|---|
| V1 fps 60 / 1% low 45 | UNVERIFIED | No real-GPU run exists. SwiftShader only. |
| V2 calls <=300, tris <=600k | PASS | 85-105 calls, ~291k tris in debug overlay (SwiftShader count is valid). |
| V3 <=25 MB gz, meshopt+KTX2 | PARTIAL | 3.8 MB dist, 398 kB gz JS, far under budget; GLBs are NOT meshopt/KTX2 compressed (tool exists, not integrated). |
| V4 pipeline | PARTIAL | Chain order correct in code; PCFShadowMap not PCFSoft (three r187 removed it; spec to be corrected). Real-GPU behaviour unverified. |
| V5 screenshot look | PASS (with caveats) | Pastel + neon signs, textured floor, AO, faces/outfits, tag visible. But characters are KayKit fantasy (wizard hats), not a variety cast. Back tag legibility at 8 m not shown in any shot. |
| V6 quality toggle live | PARTIAL | `setQuality` wired to settings; never exercised in an e2e or compared Low vs High. |
| V7 no console errors in a full round | PARTIAL | Clean in sim-only 7-mode smoke and the flow spec; no real-time 3-minute run per mode. |
| M1 movement feel | UNVERIFIED | Unit-tested constants; no human feel test. |
| M2 rip/hitstop | PARTIAL | Unit-tested; hitstop still stops input sampling (m6). Feel unverified. |
| M3 dodge/recovery | PARTIAL | Unit-tested; feel unverified. |
| M4 stamina | PASS | Unit-tested, stamina arc visible in HUD shots. |
| M5 bot personalities | PASS | `bots.ts` coward/hunter/traitor, stat test asserts flee time >2x and 150-400 ms delay. Whether they feel human: UNVERIFIED. |
| M6 determinism | PASS | Seeded RNG, no Math.random/Date.now in shared (test-enforced), determinism test. Covers few seeds. |
| A1 distinct sound per event | UNVERIFIED | Code and unit tests only; synthesised, never heard. |
| A2 heartbeat, peak <= -3 dBFS | UNVERIFIED | Engine limiter exists; no automated peak check, nothing audited by ear. |
| A3 gesture-gated audio | PARTIAL | Code path present; m9 (resume rejection) status unchecked. |
| U1 fonts | PASS | Jua + Black Han Sans self-hosted, Hangul renders in menu. |
| U2 menu->intro->round->results, keyboard | PARTIAL | Menu, pause, results all visible and polished; keyboard hints shown; full real flow needs pointer lock (debug hooks stand in). |
| U3 accessibility | PARTIAL | Shake/flash/visual warn toggles exist and are unit-tested; colour-blind tag indicators not evidenced; protected pulse flash gap (m4) unconfirmed fixed. |
| U4 layouts 16:9/21:9/1366x768 | UNVERIFIED | Only 1280x720 captured. |

## Section 3 IN list

| # | Item | Verdict | Evidence |
|---|---|---|---|
| 1 | Hero arena overhaul | PARTIAL | Looks good, but fully procedural: no CC0 prop kits, no ambientCG textures, `public/assets/arena` empty. Spec asked for modular props and PBR textures. Neon, jail, env-map gloss present. |
| 2 | Rigged animated characters | PARTIAL | 8 KayKit bodies + tints/accessories, animator with states. Not 10 distinct, fantasy art, not Quaternius per spec. |
| 3 | Post FX + quality toggle | PARTIAL | Built and wired; perf and Low/High unverified. |
| 4 | Juice | PARTIAL | Hitstop, shake, confetti (seen in shots), orbit reaction wired. Slow-mo/skippable reaction not seen in action. Paper-tear sound is synthesis, unheard. |
| 5 | Audio full set, CC0 | PARTIAL | Complete but 100% procedural synth; unheard. Spec said CC0 samples; fallback in risk table used. |
| 6 | HUD/menus | PASS | Timer, kill feed, role chip, stamina arc, mode cards, pause, results all in screenshots. Rip ring and warn arrow not captured. |
| 7 | Mechanics 1-5 | PARTIAL | Implemented and tested; warn arrow sign fixed; feel unverified. |
| 8 | Staged tear + struggle | PARTIAL | Sim + tag peel mesh exist and tested; never seen on screen in any screenshot. |
| 9 | Bot personalities | PASS | See M5. |
| 10 | Tooling | PARTIAL | Playwright with real expects, debug overlay, CREDITS.md done; footprint check not in a test; knip not clean. |

## Definition of Done (section 6) summary
Not fully met: build warning, knip, no meshopt/KTX2, no 3-minute-per-mode run, no perf numbers on target hardware. Rec: ACCEPT M1 as a vertical slice conditionally, with items below closed before calling it "done".

## Owner question: production-level, best of its kind?
No. It is a polished, stable, well-tested prototype slice. See the chat summary for the candid breakdown and the Milestone 2 backlog.
