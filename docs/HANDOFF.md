# HANDOFF (Dev 1 sim)

## For Dev 3 (client integration) - import from `src/shared/game` (barrel) or `shared/mall`, `shared/mallView`
- `createMallWorld(names, seed, { humanRole?: "runner"|"catcher" })` (also `createWorld("mall", ...)`, human runner). names[0] = human; 3 catchers + 7 runners with 10 names. Builds nav once (~0.3 s).
- `step(world, inputs, dt)` and `botInput(world, bot, dt)` dispatch on `world.mall`; `eliminate/canRip/threatOf` too. Input extras are optional: `interact` (F, level), `pick` (0-5, edge each step; elevator floor = pick-1), `boost` (edge).
- Roles reuse legacy: catcher = `role "chaser"` / team 1, runner = `role "hider"` / team 2. Ripped runner: `alive=false`, teleported into the jail (L1 east), spectate.
- Player new fields: `floor, conn{id,s,dir}, cab, item, interacting, interactProg, boostToken, boostT`. Selectors (`mallView.ts`): `playerView(world,p)` (floor,y,carry,carryColour,onConnector,inCab,interacting), `getMissionHud(world, meId)`, `getMallHud(world, meId)` (floor,digits,jailed,catchersReleasedIn,missions,cues,boost,interactProgress,carryLine,cab,pa,role + exitProgress,timeLeft,outcome), `getCues`, `visibleItems(world)` (carried/loose only), `cabViews(world)`.
- Per-step FX: `world.mall.fx[]` (missionOpen/Done, itemPickup/Drop, digit, alarm, elevatorDing, jailbreak, pa, released, tagged). Legacy `world.events` still carry rip/ripStart/struggle/warn (+ `floor`, `x`, `z`).
- End: `world.over`, `world.mall.outcome` = "escape" | "survive" | "catchers", `world.winText`, `world.winners`.
- Slice facts: round 480 s, catchers released at t=25 (`world.time` starts 0; runners get the head start), code = 2 digits (balls give 1, station 1), exit hold 8 s at `exit_console`. Rule constants in `MALL` (config.ts). Elevator hall call = tap F near `elevatorPanel(def)`; bots ignore elevators. Headless bot run: `scripts/mallRun.ts` (bundle with `npx rolldown scripts/mallRun.ts -f esm --platform node -o out.mjs && node out.mjs`).

## For Dev 2 (render/dressing)
- Level: `getMallLevel()` from `shared/level/index` -> `LevelData` (solids per floor, gates, voids, connectors, zones, spots, spawns, jail). `mall.dressing.ts` must `export const mallDressing: LevelDressing` (I created an empty placeholder because the file did not exist; overwrite it).
- Zone ids for dressing: shops `L{f}-N1..4` (north rim), `L{f}-S1..4` (south; L1 has only S1=Catcher Lounge, S4), `L{f}-W1..3`, `L{f}-E1..3` (L1-E2 = Detention Room, single door), halls `L{f}-hall`, `L1-lobby`, corner lobbies `L{f}-lobNW/NE/SW/SE`. Zone `rect` + `name` give the sign text. Shop door sides: N/S rims open toward the hall, W/E rims open east/west.
- Solid kinds: `glass` (EL-1 shaft walls, see-through), `balustrade` (atrium rails L2/L3, h 1.1), `pillar`, `shopfront` (door-side walls), `wall`. Gates: `elevatorDoor` (EL-1, open while cab doors open; state via `cabViews`), `catcherPen` (L1 lounge shutters, open at t=25), `exit` (L1 south, opens on escape).
- Connectors: stairs ST-SE-1/2 (landings `a`/`b`, length 12), escalators ESC-W1/W2 (`-up`/`-dn`), elevator EL-1 (shaft rect, door S, floors 1-3). Player render `y` = `playerView().y`.

## Dev 2 (render + characters), Stage 1
For Dev 3 (cast `render as RenderExtras` from `src/client/render`):
- `await render.buildLevel(getMallLevel())` (replaces buildArena; switches lighting/AO to the mall look). Then each frame: `render.setVisibleFloors(floors)`; `render.setCamera({y})` (y = eye height incl. floorY; drives zone ambient + lazy shop interiors + the 4 real lights).
- `render.setCabs(snapshot.cabs)` every frame (cab position + door animation); `render.setGates(openIds)` when pen shutters/exit open (e.g. `pen-*`); `render.setItems(snapshot.items)` draws loose items (only `loose:true` ones; carried items are drawn in the carrier's hand from `PlayerView.carry/carryColour`).
- Characters read `PlayerView.y` (root height), `carry`, `carryColour`, `interacting` (idle+interacting plays the interact clip), anim `interact|carry|ride`. Bodies on non-visible floors are hidden via `render.visibleFloors`.
For Dev 1: shop props are decorative, wall-hugging only (nothing blocks); add `shelf`/`counter` solids for real fixtures. Stairs render as a straight stepped flight a->b (not a switchback). Zone `name` drives signs (see `SIGNS` in mall.dressing.ts), `kind` + name keywords drive floors/props. Openings in upper slabs are cut automatically around stairs/escalators/elevator shafts.
