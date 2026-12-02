# hideIO — Product Spec: Milestone 1 "Premium Vertical Slice"

Status: authoritative. Devs implement exactly this; deviations need PM sign-off. Items tagged (hyp) are hypotheses to validate, not facts.

## 1. Vision and pillars

hideIO is the definitive playable version of Running Man's name-tag ripping (이름표 떼기): a tense, funny, beautiful 3D hunt in a real-feeling Korean variety-show set, in the browser, with no install.

Pillars:
1. **The back-tag tension.** You cannot see your own back. Every rule, sound and camera decision serves the dread of "someone is behind me" and the thrill of the rip. Warning systems (back-warning, heartbeat) give fair counterplay, never certainty.
2. **Variety-show presentation.** Bright saturated pastel and neon sets, bold Korean-style captions, stingers, confetti, slow-mo reactions. It looks like a broadcast, not a tech demo.
3. **Game feel first.** Responsive movement, 30-65 ms hitstop, camera trauma, juke dodge, staged tear. Every rip is a moment worth replaying.
4. **Humans, not bots.** Opponents have personalities (coward, hunter, traitor), reaction delay and mistakes, so matches feel like playing the cast.

Identity rules stay exactly as in PLAN.md: tag on the back, torn tag = out, jail holds the eliminated, no helping from jail. Existing 7 modes remain playable and unbroken (see section 3).

## 2. Quality bar (testable acceptance criteria)

Reference machine: 2020 M1 MacBook Air / equivalent integrated GPU, Chrome, 1920x1080 window, "High" preset, pixel ratio capped at 1.5.

**Visuals**
- V1: Median 60 fps, 1% low >= 45 fps on the hero arena with 10 characters; "Low" preset holds 60 fps on a 2017-class laptop (hyp, verify on available hardware).
- V2: Draw calls <= 300 and <= 600k triangles per frame (read from `renderer.info`; shown in a `?debug=1` overlay).
- V3: Total download for first playable <= 25 MB gzip; characters/props are meshopt + KTX2 compressed; no texture above 2048 px.
- V4: Pipeline per the graphics research: sRGB output, ACES tone mapping (exposure 0.8-1.1), HDRI environment via PMREM (envMapIntensity ~0.5), pmndrs EffectComposer (HalfFloat, multisampling 0): Render -> N8AO -> Bloom/Vignette/ToneMapping -> SMAA. One shadow-casting hero light (PCFSoft 2048, bias -0.0005, normalBias 0.02), 2-4 dynamic lights max.
- V5: A QA screenshot (Playwright, section 6) of the arena must show: no flat-grey surfaces or untextured primitives, visible soft contact shadows/AO under shelves and characters, bloom on neon signage, a colour palette that reads pastel + neon, characters with faces/clothes (not capsules), readable name-tag on each back at 8 m.
- V6: Quality toggle (Low/Med/High) switches AO, bloom, shadow size, pixel ratio live without reload.
- V7: No console errors/warnings during a full round.

**Mechanics and feel**
- M1: Input-to-visible-motion latency <= 1 frame at 60 fps; accel 0.1 s to full speed, decel 0.06 s, 0.1 s input buffer for rip/dodge.
- M2: Rip: hold E within range and back cone; tear is staged (section 3). Hitstop 50 ms on success (30 ms for the victim-side whiff), applied to the presentation only, never the sim clock.
- M3: Dodge (Space tap while moving, or Shift tap): 0.2 s i-frames, 1.2 s cooldown, 0.25 s recovery after a whiffed rip.
- M4: Sprint stamina: 3 s of sprint, 2 s regen after 0.7 s delay; exhausted = walk speed for 1 s.
- M5: Bots: reaction delay 150-400 ms randomised per bot; a bot's behaviour is observably distinct per personality over a 3-minute round (verified by headless sim stats in tests: e.g. coward flee-time > 2x hunter).
- M6: All sim logic deterministic given a seed (replace `Math.random` in `src/shared` with a seeded RNG; same seed + inputs = identical `World` after N steps, unit-tested).

**Audio**
- A1: Every gameplay event has a distinct sound (footstep per surface-agnostic pair, rip start, tag tear, victim yelp, elimination stinger, round start/end stingers, heartbeat, UI click/hover, ambient mall bed). Master/SFX/Music sliders persist.
- A2: Proximity heartbeat starts <= 6 m behind-hostile, rate and volume scale with distance; loudness normalised (no clipping; peak <= -3 dBFS).
- A3: Audio starts only after first user gesture; no unhandled promise rejections.

**UX**
- U1: Rounded bold HUD font (Jua for Latin/Hangul UI, Black Han Sans for captions), self-hosted. HUD is HTML/CSS, never blocks pointer lock.
- U2: Menu -> mode select -> 3-2-1 intro -> round -> result screen with stats, all animated (CSS/JS tweens), keyboard-navigable.
- U3: Accessibility toggles: reduce camera shake, reduce flashes, visual-only back-warning (screen-edge arrow) in place of audio-only cues, colour-blind-safe tag indicators.
- U4: 16:9 and 21:9 and 1366x768 all lay out without overlap; resize handled live.

## 3. Milestone 1 scope

**Hero arena:** one fully overhauled, bespoke "Department Store" (the existing map footprint and collision boxes are preserved or migrated by Gameplay; art is replaced). Other modes use this arena in M1.

**IN (must ship)**
1. Full visual overhaul of the hero arena: modular CC0 props, textured walls/floors (ambientCG), neon signage, glossy floor reflections via env map only (no SSR), a lit jail room, baked-feel lighting with one hero light plus emissive neon and a few point lights. Baked lightmaps = stretch only.
2. Rigged, animated characters: 10 skinned characters from one shared rig, states idle/walk/run/rip/stunned (+ dodge, eliminated), crossFade 0.25 s, visible tag on the back with a tearing animation.
3. Post FX stack (V4), quality toggle.
4. Juice: hitstop, squared-trauma shake (visual offset only), paper-tear SFX, confetti burst, elimination reaction (<2 s, skippable) incl. brief slow-mo on the final rip of a round.
5. Audio: full SFX set + music bed + stingers (A1-A3), CC0 only.
6. New HUD/menus: timer, kill feed with show-style captions, role chip, stamina bar, rip ring, back-warning indicator, mode select cards, pause, results.
7. Mechanics 1-5: back-warning + heartbeat, rip juice, responsive movement, dodge/juke with whiff recovery, sprint stamina.
8. Mechanic 6: staged tag tear (0 -> 50% visible partial rip -> 100%), victim struggle mash (tap E/Space to shake attacker, extends tear time up to +0.25 s; sim-level, deterministic).
9. Mechanic 13: bot personalities (coward/hunter/traitor), reaction delay, mistakes (lose track, mis-time a rip, flee wrong way).
10. Tooling: Playwright screenshot QA, `?debug=1` perf overlay, CREDITS.md.

**OUT (later milestones)**: 7 pre-round missions, 8 full kill cam replays (only the in-slice reaction is in), 9 spy ruleset config, 10 alliances and betrayal banner, 11 ghost tasks/most-wanted, 12 items, 14 spectator polish and pacing spikes (basic spectate stays), 15 tutorial/lobby/cosmetics, extra arenas, baked lightmaps, WebGPU, multiplayer. Keep `src/shared` DOM-free and deterministic so multiplayer drops in later.

## 4. Architecture and file ownership

Rule: one owner per file. Nobody edits a file they do not own; request changes through the interface below. Current `src/client/main.ts` and `index.html` are replaced as described.

**Camera/perspective decision:** first person stays the core view (you cannot see your own back). Third-person/orbit is used only for lobby backdrop, elimination reaction, spectate, and results.

### Ownership map

| Dev | Owns (exact paths) |
|---|---|
| **Gameplay** (integration owner) | `src/shared/**` (split `game.ts` into `sim.ts`, `bots.ts`, `rng.ts`, `types.ts`, `config.ts`, `map.ts`; keep `game.ts` as a re-export barrel; tests `src/shared/*.test.ts`), `src/client/api.ts`, `src/client/input.ts`, `src/client/session.ts` (fixed 60 Hz loop, builds snapshots, dispatches events), `src/client/main.ts` (thin bootstrap that wires modules), `vitest` config, `package.json`, `tests/e2e/**` |
| **Graphics/Environment** | `src/client/render/**` (`renderer.ts`, `postfx.ts`, `lighting.ts`, `environment.ts`, `arena.ts`, `cameraRig.ts`, `quality.ts`, `debugOverlay.ts`), `public/assets/env/**`, `public/assets/arena/**`, `tools/optimize-assets.mjs` |
| **Character/Animation** | `src/client/characters/**` (`characterFactory.ts`, `animator.ts`, `tagMesh.ts`, `nameplate.ts`, `droppedTag.ts`), `public/assets/characters/**` |
| **UI/Audio/Juice** | `index.html`, `src/client/ui/**` (`hud.ts`, `menus.ts`, `captions.ts`, `killfeed.ts`, `styles.css`), `src/client/audio/**` (`audioEngine.ts`, `sfx.ts`, `music.ts`), `src/client/juice/**` (`hitstop.ts`, `shake.ts`, `confetti.ts`, `director.ts`), `public/assets/audio/**`, `public/assets/fonts/**`, `CREDITS.md` (all devs append only via PR to this dev) |

Shared-by-nobody: `docs/**` is PM only. `README` is PM only.

### Interface contract: `src/client/api.ts` (Gameplay writes it in hour 1, then frozen; changes need PM approval)

```ts
import type { Mode, Role, TagType } from "../shared/types";

export type AnimState = "idle" | "walk" | "run" | "rip" | "struggle" | "dodge" | "stunned" | "out";

export interface PlayerView {            // render-only copy, produced each frame by session
  id: string; name: string; x: number; z: number; yaw: number; speed: number;
  anim: AnimState; alive: boolean; tagOn: boolean; tagTear: number; // 0..1 staged tear
  team: number; role: Role; tagType: TagType; isMe: boolean;
  ripTargetId: string | null; protectedT: number;
}
export interface HudView {
  mode: Mode; time: number; timeLimit: number | null; aliveCount: number; total: number;
  stamina: number;            // 0..1
  dodgeCd: number;            // 0..1 (1 = ready)
  ripProgress: number;        // 0..1
  threat: { dist: number; bearing: number } | null; // nearest hostile behind-ish; bearing rad, rel. to view
  roleLine: string;
}
export interface Snapshot { t: number; players: PlayerView[]; dropped: { owner: string; x: number; z: number }[]; hud: HudView; }

export type FxEvent =
  | { type: "ripStart"; attacker: string; victim: string }
  | { type: "ripStaged"; attacker: string; victim: string; stage: 1 | 2 }
  | { type: "ripSuccess"; attacker: string; victim: string; x: number; z: number }
  | { type: "ripWhiff"; attacker: string }
  | { type: "dodge"; id: string }
  | { type: "struggle"; victim: string }
  | { type: "warn"; level: 0 | 1 | 2; dist: number; bearing: number } // only for the local player
  | { type: "eliminated"; id: string; by: string | null }
  | { type: "roundStart" } | { type: "roundEnd"; winText: string; winners: string[] }
  | { type: "caption"; text: string; tone: "info" | "hype" | "betray" }; // show-style

export interface Modules {                 // each dev exports a factory returning one of these
  render: RenderApi; characters: CharacterApi; ui: UiApi; juice: JuiceApi; audio: AudioApi;
}
export interface RenderApi {
  init(canvas: HTMLCanvasElement): Promise<void>;
  scene: import("three").Scene;
  buildArena(mode: Mode): Promise<void>;
  setCamera(p: { x: number; y: number; z: number; yaw: number; pitch: number; lookBack: boolean; offset: { x: number; y: number; roll: number } }): void;
  render(dt: number): void;
  setQuality(q: "low" | "med" | "high"): void;
  resize(): void;
}
export interface CharacterApi {
  sync(players: PlayerView[], dt: number): void;      // creates/updates/removes; sets scene content under render.scene
  playOneShot(id: string, anim: AnimState): void;
  setHidden(id: string, hidden: boolean): void;       // hide local body in first person
  spawnDroppedTag(owner: string, x: number, z: number): void;
}
export interface UiApi { showMenu(): Promise<{ mode: Mode }>; update(s: Snapshot): void; caption(text: string, tone: string): void; showResult(winText: string, stats: Record<string, number>): Promise<"again" | "menu">; }
export interface JuiceApi { onEvent(e: FxEvent): void; update(rawDt: number): number /* simDt scale: 0 during hitstop, <1 slow-mo */; cameraOffset(): { x: number; y: number; roll: number }; }
export interface AudioApi { unlock(): void; onEvent(e: FxEvent): void; update(s: Snapshot): void; }
```

### Data flow (one-way, per frame)
`input.ts` -> `Input` -> `shared.step()` (sim, scaled dt from `juice.update`) -> `world.events` mapped by `session.ts` to `FxEvent` -> fan out to `juice`, `audio`, `ui`, `characters.playOneShot` -> `session` builds `Snapshot` -> `characters.sync`, `ui.update`, `audio.update` -> `render.setCamera` (+ `juice.cameraOffset`) -> `render.render`.
The shared sim gains: `GameEvent` extended with `ripStaged/ripWhiff/dodge/struggle`, per-player `stamina`, `dodgeT`, `dodgeCd`, `recoverT`, `tearProgress`, `bot.personality`, `reactionT`; `T` constants for all numbers in section 2. New `Input` fields: `dodge: boolean`, `struggle: boolean`.

### Integration order
- **Hour 1**: Gameplay commits `api.ts` + stub implementations of all five interfaces in `src/client/stubs.ts` (Gameplay-owned, deleted at integration) so everyone can run `npm run dev` against stubs.
- **Day 1-2**: each dev builds in isolation against the stub (e.g. Graphics with a test page `?scene=arena`, Character with `?scene=chars`; these query-param harnesses live in each dev's own folder and are registered by `main.ts` via dynamic import, Gameplay adds the router line once).
- **Checkpoint A (end of day 2)**: real Render + Characters swapped in; UI+Audio+Juice swapped in at Checkpoint B (day 3). Gameplay features 1-5 land behind events, already consumable by juice/audio.
- **Checkpoint C (day 4)**: features 6 and 13 land; full playtest; bug bash. **Day 5**: perf pass, polish, DoD review.

## 5. Work packages

### WP-Gameplay (owner of sim, input, movement, bots, integration)
Deliverables
1. Module split of `game.ts`; seeded RNG (`rng.ts`); existing 7 modes unchanged in behaviour (existing tests green, add tests).
2. Movement: acceleration/deceleration, 0.1 s input buffer, tuned collision sliding (no snagging on box corners; test).
3. Dodge (i-frames 0.2 s, cd 1.2 s), whiffed-rip recovery 0.25 s; sprint stamina; new `T` constants.
4. Back-warning logic: `warn` event level 1 when a hostile who can rip me is within 6 m and in my rear arc; level 2 under 3 m. Never fires through walls (use `hasLOS`).
5. Staged tear (`tearProgress`, stage events at 0.33/0.66), struggle mash (each press: -0.12 s progress, 0.15 s lockout; cap +0.25 s total).
6. Bot personalities, reaction delay 150-400 ms, mistakes; `botInput` driven by seeded RNG.
7. `session.ts`, `input.ts` (WASD, mouse look, Q look-behind, E rip, Shift sprint, Space dodge/struggle, pointer lock, gamepad optional/stretch), `main.ts` bootstrap, `api.ts`, stubs, Playwright setup (`@playwright/test` devDependency, `tests/e2e/screenshot.spec.ts` that loads `?debug=1&seed=1&autoplay=1`, waits for `window.__hideio.ready`, captures canvas PNGs to `tests/e2e/out/`, gitignored; use `--use-gl=angle --use-angle=swiftshader`/headless GPU flags and `preserveDrawingBuffer` only under `?debug=1`).
Acceptance: all numbers in section 2 (M1-M6) verified by unit tests; `npm test` includes determinism test and bot-personality stat test; sim never imports DOM/three.
Assets: none.

### WP-Graphics (arena, lighting, post FX, camera)
Deliverables
1. `renderer.ts` (WebGLRenderer, SRGB, ACES, pixel ratio cap 1.5, shadow map), `postfx.ts` (pmndrs `postprocessing` + `n8ao` as exact chain in V4; add as dependencies), `quality.ts` presets, `environment.ts` (Poly Haven indoor HDRI as `.hdr` or pre-baked KTX2 PMREM, <= 1.5 MB at 1k), `lighting.ts`.
2. `arena.ts` + assets: department store built from Kenney (furniture, city/commercial kits), Quaternius, KayKit props and ambientCG PBR textures (1k max, KTX2), merged/instanced to meet V2. Visual identity: pastel walls, glossy tiled floor, neon store signs (emissive for bloom), hanging ceiling lights, a distinct lit jail room, floor colour-zones for readability. Collision stays `Box[]` in shared; arena meshes must match boxes within 0.1 m (a test script compares box footprints to mesh bounds, run in e2e).
3. `cameraRig.ts`: FOV 75 (+4 on sprint, lerped), head bob (disable under reduce-motion), look-back, applies juice offset, plus orbit camera for reaction/results.
4. `debugOverlay.ts` (fps, draw calls, tris, from `renderer.info`).
5. `tools/optimize-assets.mjs` wrapping `gltf-transform optimize --compress meshopt --texture-compress ktx2`.
Acceptance: V1-V7; screenshot set attached to the PR (menu backdrop, corridor, open floor, jail, close-up of a back tag, Low vs High).
Assets: Poly Haven (CC0), ambientCG (CC0), Kenney, Quaternius, KayKit; each listed in `CREDITS.md` with URL and license.

### WP-Character (characters, animation, tags)
Deliverables
1. `characterFactory.ts`: load one Quaternius (rigged, Universal Animation Library) GLB once; `SkeletonUtils.clone` per player; 10 distinct looks via per-instance material colours/outfit tint (shared geometry, cloned materials only) and hair/accessory meshes; Running-Man-style personalities by name.
2. `animator.ts`: AnimationMixer per character; states per `AnimState`, crossFade 0.25 s; locomotion blend by `speed`; one-shots for rip (looped reach while holding), dodge (roll/side-step), stunned, out (slump then sit in jail); anim time scale tied to `speed` to avoid foot sliding.
3. `tagMesh.ts`: Velcro name-tag on back (rounded plane + CanvasTexture of the name, bold Jua font via `document.fonts`), `tagTear` 0..1 peels from one edge with a vertex/bone-free shader-less rotation; torn tag flutters away and `droppedTag.ts` shows it on the floor (revive mode), with bob + glow ring.
4. `nameplate.ts`: world-space billboard marker for allies/team colours only (never reveals roles); occluded markers faded.
5. First-person: local body hidden (`setHidden`) but still casting shadow (`colorWrite=false` shadow-only material).
Acceptance: 10 characters draw in <= 40 draw calls total (merge static accessories; <= 15k tris each at LOD0, one LOD at > 18 m); no T-pose frame on spawn; no foot sliding > 0.1 m per step cycle (visual check in `?scene=chars` harness with speed slider); animated tag visible from behind at 8 m in screenshot.
Assets: Quaternius Universal Animation Library + Ultimate Modular Men/Women (CC0), KayKit Adventurers (CC0) as fallback. Mixamo only as an optional local-dev fallback, never committed.

### WP-UI/Audio/Juice (HUD, menus, sound, feel)
Deliverables
1. `index.html` shell + `ui/styles.css`: Jua + Black Han Sans self-hosted (OFL, include license text), design tokens (pastel yellow #FFD93D, hot pink, mint, navy), rounded cards, drop-shadow outlines. Replaces the old inline styles.
2. `hud.ts`: tweened countdown timer, alive counter, stamina arc, dodge-ready pip, rip ring with torn-edge look, role chip, back-warning edge arrow (visual accessibility variant, level 1 amber, level 2 red pulse), kill feed with portraits-less name chips, crosshair.
3. `menus.ts`: animated title (Korean + English), mode cards (7), settings (quality, volumes, shake, flash reduce, sensitivity), pause, 3-2-1 intro, results screen with stats (rips, dodges, survive time) and Play again / Change mode.
4. `captions.ts`: show-style captions on events (e.g. "GOTCHA!" on rip, "OUT!" on elimination), Hangul sound-effect text popups, staggered pop-in animation, <= 1 caption per 1.2 s.
5. `juice/`: `hitstop.ts` (returns sim dt scale; 50 ms success, 30 ms whiff; never skips input sampling), `shake.ts` (trauma 0..1 decays 1.6/s; offset = trauma^2 * noise; max 0.06 m pos, 1.8 deg roll; scaled by accessibility), `confetti.ts` (InstancedMesh pool of 300, added under `render.scene` via a group handed in at init), `director.ts` (elimination reaction: 1.2 s orbit shot + 0.4x slow-mo, skip with any key; slow-mo on last rip of round).
6. `audio/`: WebAudio engine with buses (master/sfx/music), pooled one-shots with pitch variation +-6%, heartbeat loop with rate/gain driven by `warn` events, ambient bed, stingers, spatial panning for others' footsteps and rips (PannerNode).
7. `CREDITS.md`, with sections Code, Models, Textures/HDRI, Audio, Fonts.
Acceptance: A1-A3, U1-U4; reduce-flash and reduce-shake toggles verifiably zero the effect (unit test on `shake.ts`, `hitstop.ts`); audio peaks -3 dBFS.
Assets: Kenney audio packs (Impact, Interface, UI, Casino for stings), freesound CC0 only (record URL and uploader in CREDITS.md), OpenGameArt CC0. Paper-tear: layer a CC0 paper-rip sample + a short synthesized noise burst. Music: CC0 upbeat loop (Kevin MacLeod is CC-BY, not CC0: avoid unless attribution is recorded in CREDITS.md and shown in the credits screen).

## 6. Definition of Done (senior engineer review)

- [ ] `npm run dev` runs clean; `npm test` green; `npm run build` (tsc strict + vite) green with zero warnings introduced.
- [ ] All section 2 criteria verified; perf numbers (fps, draw calls, tris, download size) pasted into the PR for High and Low presets.
- [ ] Playwright screenshot set (menu, corridor, open floor, jail, rip moment, results) committed to the PR description (not the repo); no blank canvases.
- [ ] `src/shared` has no DOM/three imports, no `Math.random`/`Date.now`; determinism test passes.
- [ ] Each dev touched only owned files (diff check by path against section 4).
- [ ] `api.ts` unchanged since freeze, or changes approved.
- [ ] No dead code, no unused exports (`ts-prune`/`knip` clean), no commented-out blocks, no leftover stubs.
- [ ] Every asset is CC0 or redistributable and listed in `CREDITS.md` with source URL and license; no Mixamo/raw proprietary files; font licences included.
- [ ] Assets optimised via the gltf-transform script; no uncompressed texture > 2048 px; `public/assets` size <= 40 MB.
- [ ] No console errors or warnings during a 3-minute full round in each of the 7 modes (Playwright smoke).
- [ ] Accessibility toggles functional; settings persist in localStorage with try/catch.
- [ ] Resize, tab-hidden pause, pointer-lock loss and context-loss handled without crash.
- [ ] README/PLAN.md untouched by devs; PM updates docs after review.

## 7. Risks and fallbacks

| Risk | Mitigation / fallback |
|---|---|
| Characters look inconsistent or Quaternius rig clashes with accessory assets | Ship one body mesh and differentiate with tint, hair and accessories only; fall back to KayKit Adventurers. Never mix art kits within one character. |
| Perf miss (V1/V2) from N8AO + shadows on integrated GPUs | Drop to half-res AO, then disable AO on Med, bloom on Low; reduce shadow map to 1024; cap pixel ratio 1.0 on Low. Auto-select preset from a 2 s warm-up fps probe (hyp). |
| Arena art takes too long | Cut to 2 zones (main floor + jail) and one hallway; reuse modular kits with two palettes. Lighting/post FX deliver most of the perceived quality, so protect those first. Lightmaps stay out of scope. |
| Headless Playwright screenshots blank | Use headless=new with `--use-gl=angle --use-angle=swiftshader`, `preserveDrawingBuffer` under `?debug=1`, and fall back to Chrome DevTools MCP captures. Gameplay owns this; do not block other devs on it. |
| Interface churn between devs | `api.ts` frozen after hour 1; stubs let everyone run independently; integration owner is Gameplay; PM arbitrates in one working day. |
| Audio assets lacking or licence unclear | Synthesize SFX in WebAudio (noise bursts, envelopes) for tear/hits as the fallback; omit any clip without a clear CC0 record. |
| Staged tear/struggle feels frustrating | Constants live in `T`; ship a playtest setting (ripTime, struggle strength) in `?debug=1`; target a 15-25% victim save rate vs. attentive human (hyp). |
| Bots feel dumb/unfair after personality changes | Keep seeded stat tests; mistakes capped (<= 1 per 20 s per bot); coward never refuses to defend in last 3 players. |
| Scope creep (missions, alliances, items) | Hard cut: anything not in section 3 IN is rejected until Milestone 1 DoD passes. |
