# hideIO Milestone 2: "Mall Mission"

Status: authoritative for M2; overrides PRODUCT.md where they conflict. The owner cut *process* only (prototype first, max 3 devs, no QA/test plans, bots are throwaway). The **design target is the full game**: 5-floor mall, all connector types, 8 missions. Only the build is staged.

**Multiplayer-ready architecture (binding)**: the shared sim is authoritative and deterministic; it consumes only `Map<playerId, Input>`; a bot is just a function that produces an `Input` (so a networked human is the same thing); no sim code may read the DOM, the camera or `isBot` for rules; world state is plain serialisable data (`World`, `MissionState`, `ItemState`).
Tags: **ASSUMED** = invented/unverified, tune in `src/shared/config.ts`. **(coin-flip)** = decided, do not relitigate.

## 0. Decisions

| # | Decision |
|---|---|
| D1 | One shipping mode: **Mall Mission** (`Mode = "mall"`), the one-sided rules generalised: catchers cannot be ripped, runners cannot rip. |
| D2 | The 7 old modes become **legacy**: keep compiling and keep their tests on the old `makeMap()`; hidden from the menu unless `?legacy=1`. (coin-flip: hide, not delete; they are the sim's regression net.) |
| D3 | **3 catchers vs 7 runners.** You are a runner by default; menu has a Runner/Catcher toggle. |
| D4 | Round **8:00**, 25 s runner head start. Runners win by ESCAPE (5 digits via missions, then open the Exit Gate) or SURVIVE (>= 3 tagged at the timer). Catchers win by leaving <= 2 runners. |
| D5 | **8 missions** (sec 2). Prototype slice ships 2, the rest follow in Stage 2. |
| D6 | Vertical travel = **per-floor 2D sim** (`floor,x,z`; connectors are typed portals). Rejected: full 3D collision. |
| D7 | Mall = 5 floors (B1, L1, L2, L3, L4 rooftop), 96x64 m, 6 stair cores + grand stair + service stair, 6 escalator pairs, 4 elevator cabs in 3 banks. **First slice = L1, L2, L3 via a floor mask**, 1 stair, 1 escalator pair, 1 elevator, then the rest. |
| D8 | Semi-realistic art from CC0 sources only (sec 6). |
| D9 | 3 devs with disjoint files (sec 8). Bots are minimal placeholders (sec 5). |

## 1. Game design

### 1.1 Running Man grounding
- Name-tag ripping, mall arenas, one-sided chaser rule (일방룰), jail for the ripped: from PLAN.md (secondhand; namu.wiki was blocked).
- A web search this session surfaced Season 1 Episode 1: a mall after closing, sealed exits, a five-digit passcode earned by completing challenges while avoiding capture (secondhand, from a TV listing snippet, not opened in full). This is our precedent for "5 digits, then the exit".
- "Running Ball", slip missions, safe-cracking, jail-break item flow: **ASSUMED**, written in the show's idiom; I could not verify a specific episode using them. All numbers are ASSUMED.

### 1.2 Rules (config `MALL`)
- Counts: 3 catchers, 7 runners (10 agents). Runner `speedMul` 1.06, catcher 1.00 (runners faster in a straight line; catchers win on information and numbers). Carrying a ball: x0.95 speed and sprint drains 1.3x. Carrying a crate: no sprint, x0.92.
- Unchanged: rip (E hold 0.35 s, range 1.4 m, back cone 60 deg), staged tear, struggle, runner dodge, stamina, runner back-warning. Catchers: no dodge, no warning.
- Interact key = **F** (hold/tap per mission). Interacting = walk speed only, progress ring, cancels if you leave radius `r`, you can still be ripped.

**Timeline** (world.time): -25..0 head start (catchers locked in the Catcher Lounge, B1 south, shutters) | 0 round start, Phase 1 missions open | 25 catchers released | 90 Phase 2 | 180 Phase 3 | 270 Phase 4 (Jackpot Safe, Jailbreak) | 360 Final Rush (catchers x1.04, every 20 s the PA names the floor of the runner with most mission progress) | 480 timer.

**Win conditions** (checked in this order each step):
1. **ESCAPE** (gold): 5 digits collected and a runner holds F 8 s at the Exit Console (L1 entrance, `exit_console`, r 1.5). Holder ripped or leaving cancels; progress decays 2x. All runners (including jailed) win. The PA announces "THE EXIT IS BEING OPENED" when the hold starts.
2. **CATCHERS**: tagged runners <= 2 (5 ripped). (7 runners: "rip all" is unrealistic; tune `catchWinAlive`.)
3. **TIMER**: tagged runners >= 3 -> **SURVIVE** (silver, "survived but the code stayed locked"), else catchers.

**When a carrier is ripped**: progress in the world is safe, progress in a body is lost. Digits already awarded are permanent. A carried ball becomes a *loose ball* at the rip (floor,x,z): any runner picks it up (walk over, 0.3 s), catchers cannot; after 25 s untouched it returns to a random unused hide spot. A crate drops, any runner may carry it on, resets to its shelf after 20 s with a fresh 120 s window. Station/pad/safe progress is stored on the station and decays.

**Jail**: Detention Room on B1 east (slice: L1, see 4.4). Ripped runners are teleported in, spectate, cannot interact. **Revive**: only via the **Jailbreak** mission: a runner fetches the Jail Key from the L4 Management Office and holds F 4 s at the rescue spot; frees ALL jailed runners, 3 s protection, spawn at the cell door, exact siren ping to catchers. (coin-flip: free-all, simple and swingy.) Opens at t=270 (or early at >= 3 jailed after t=150). One use per round. The old dropped-tag revive is not used.

**Catcher information** (all ASSUMED, `MALL.intel`): PA hint when a mission opens (8 s delay, floor + zone name only), a second when it is being worked (12 s delay), throttled 1 per 10 s per mission. Alarms: Jackpot cracking pings the catcher minimap every 3 s with a 6 m error circle. Ball pickup gives a 3 s, 15 m circle pulse. Footsteps and elevator dings (3.7). A runner who has not moved > 6 m for 45 s is named in a PA hint (anti-hiding). No wallhack.

**Fairness and anti-camping**: every mission spot has >= 2 exits (authoring rule); catchers cannot start a rip within 6 m of the jail door/rescue spot; **Spot Hop** (Hold Station and Jackpot Safe have a primary and backup spot on different floors; if catchers dwell within 10 m of the primary for 25 cumulative seconds it hops once to the backup, HUD "LOCATION CHANGED"); runners have 0.5 s `protectedT` after leaving a connector or cab; catchers spawn locked; runner spawns >= 35 m path distance from the lounge.

Tuning knobs live in `MALL` config (`catchWinAlive`, mission durations, catcher sense radius, Final Rush); no win-rate targets are set until real players exist.

## 2. Missions (8)

Common: runners may pin up to 3 on the HUD; digits are team-wide and reveal the next digit of a seeded 5-digit code (HUD `7 _ 3 _ _`). Digits available = 7 (needs 5), so blocking one mission never wins.

| id | Scope | Opens | Reward | Mechanic |
|---|---|---|---|---|
| `runningBall` | team | 0 s | 1 digit at 4 of 6 delivered | Search shops, carry, deliver. **Slice.** |
| `selfieRoute` | personal | 0 s | boost token | 3 landmarks in order, 75 s. |
| `holdStation` | team | 0 s | 1 digit | 30 progress-seconds on a console. **Slice.** |
| `delivery` | team | 90 s | 1 digit | Crate between floors, 120 s. |
| `triplePress` | team (co-op) | 180 s | 1 digit | 3 runners, 3 pads, 8 s together. |
| `codeLock` | team (puzzle) | 180 s | 1 digit | Memory sequence of 5 within 30 s. |
| `jackpotSafe` | team (risk) | 270 s | 2 digits + boost | 12 s crack with a loud alarm. |
| `jailbreak` | team (comeback) | 270 s | frees all jailed | Key from L4 to the B1 jail. |

**runningBall**: 6 coloured balls hidden at start in 6 of 24 `ballHide` spots (seeded; spread over floors, >= 1 per active floor, 2 on B1). Search = hold F 1.2 s at r 1.4 (the runner sees "nothing" ticked for themselves otherwise). A found ball is carried (visible in hand, so catchers can see it; max 1 per runner). Deliver by tapping F at the Ball Rack (L1 plaza stage, `ball_rack`, r 2.0). 4 of 6 = digit; later balls give a boost token. HUD: 6 ball slots.
**selfieRoute**: tap F at the L1 Info Desk to draw 3 of 6 landmarks (statue, claw machine, flower wall, photo booth, K-pop wall, fountain) with a 75 s timer; tap F at each (r 2.0) in order. Fail = 30 s cooldown. Reward: boost token.
**holdStation**: console `station_a` (L3 cinema projection room), backup `station_b` (L2 kids stage). One holder +1/s, two +2/s (cap 2), 30 s needed, decays 0.5/s when empty. Holder ripped: progress stays.
**delivery**: pick up a Grocery Crate (B1 FreshMart `crate_pick`; slice: L1 supermarket corner) and drop it at the L3 restaurant kitchen counter (`crate_drop`) within 120 s. The vertical-travel mission by design (B1 to L3 = 3 floors).
**triplePress**: pads `pad_1..3` (L2, west/north/east rings around the void, ~30 m apart, r 1.2). All three occupied simultaneously for 8 s; resets if any empties. Needs >= 3 tagged runners, else shows "needs 3 runners" (not failed).
**codeLock**: console `lock_a` (L3 arcade), backup `lock_b` (L1 electronics). Tap F: console flashes a sequence of 5 from 4 coloured buttons (1.0 s each). Then press keys `1-4` in order within 30 s while within r 2.5. Wrong key: 5 s lockout + one alarm ping to catchers, same sequence restarts. Success: digit.
**jackpotSafe**: `safe_a` (L2 jewellery row), backup `safe_b` (L4 lounge; slice: L3). Hold F 12 s solo / 7 s with a partner (cap 2). From second 1: siren on that floor, catcher minimap ping every 3 s. Release: decays 1.5/s. Reward: 2 digits and a boost token.
**jailbreak**: `key_cabinet` (L4 Management Office): hold F 6 s to take the Jail Key (can sprint, visible in hand); `jail_panel` (B1): hold F 4 s. Key lost on rip: drops, resets to the cabinet after 20 s.

**Boost token** (selfie, late balls, safe): press `B`: stamina refill + 12% speed for 6 s (sim `p.boost`). Max 1 held.

**Pacing**: Phase 1 (0-90 s) light and wide (balls, selfie, station); Phase 2 forces vertical travel (delivery); Phase 3 forces grouping (triple press, code lock); Phase 4 offers the gamble and the comeback (safe, jailbreak); Final Rush punishes the leader; the 8 s exit hold is the finale.

### 2.1 Schema (src/shared/missions/types.ts)

```ts
import type { FloorId } from "../level/types";

export type MissionKind = "runningBall" | "selfieRoute" | "holdStation" | "delivery" | "triplePress" | "codeLock" | "jackpotSafe" | "jailbreak";
export type MissionStatus = "locked" | "open" | "active" | "done";
export type ItemKind = "ball" | "crate" | "jailKey";

export interface MissionReward { digits: number; boostToken: boolean; freeJailed: boolean }
export interface Intel { onOpen: boolean; onWork: boolean; alarmEverySec: number; alarmErrorM: number; exact: boolean }

export interface RunningBallParams { kind: "runningBall"; balls: number; needed: number; searchSec: number; searchR: number; rackSpot: string; hideSpots: string[]; looseResetSec: number; pulseR: number }
export interface SelfieParams { kind: "selfieRoute"; deskSpot: string; landmarkSpots: string[]; pick: number; windowSec: number; r: number; cooldownSec: number }
export interface HoldStationParams { kind: "holdStation"; spots: [string, string]; needSec: number; maxHolders: 1 | 2; decayPerSec: number; r: number }
export interface DeliveryParams { kind: "delivery"; pickSpot: string; dropSpot: string; windowSec: number; resetSec: number; walkMul: number }
export interface TriplePressParams { kind: "triplePress"; padSpots: string[]; holdSec: number; r: number; minRunners: number }
export interface CodeLockParams { kind: "codeLock"; spots: [string, string]; buttons: number; length: number; showSecPerSymbol: number; inputWindowSec: number; lockoutSec: number; r: number }
export interface JailbreakParams { kind: "jailbreak"; cabinetSpot: string; panelSpot: string; cabinetHoldSec: number; panelHoldSec: number; looseResetSec: number; earlyOpenJailed: number; earlyOpenAt: number }
export interface JackpotParams { kind: "jackpotSafe"; spots: [string, string]; needSec: number; soloSec: number; pairSec: number; decayPerSec: number; r: number }
export type MissionParams = RunningBallParams | SelfieParams | HoldStationParams | DeliveryParams | TriplePressParams | CodeLockParams | JackpotParams | JailbreakParams;

export interface MissionDef {
  id: string; kind: MissionKind; title: string; blurb: string; icon: string;
  opensAt: number; reward: MissionReward; intel: Intel; params: MissionParams;
}
export interface MissionState {
  id: string; status: MissionStatus; progress: number; // 0..1 for HUD
  holders: string[]; spotIdx: 0 | 1; hopped: boolean; campT: number;
  data: Record<string, number>;                       // kind-specific counters
}
export interface ItemState {
  id: string; kind: ItemKind; missionId: string; floor: FloorId; x: number; z: number;
  carrier: string | null; loose: boolean; looseT: number; homeSpot: string; colour: number;
}
```

## 3. Vertical travel (shared deterministic sim)

**Model (accepted)**: every floor has its own 2D collision map. A player has `floor: FloorId`, `x`, `z`, and optionally `conn` (on a stair/escalator) or `cab` (in an elevator). `y` is derived for rendering only: `floorY(floor) + connector interpolation`. Reasons: reuses `collide`/`hasLOS` unchanged per floor, trivially deterministic, bots plan on a graph, no slope/step physics. **Fallback if it fails** (e.g. cross-void LOS feels wrong): stacked 3D AABB boxes with a `y` axis and ramp triggers; cost is rewriting `collide`, `hasLOS`, rip range and all bot logic, so only if the prototype proves 2D-per-floor unplayable.

Floor-to-floor height 5.0 m. `floorY(f) = (f - 1) * 5` (B1 = -5, L1 = 0).

### 3.1 Connector types
```
stairs      a landing, b landing, length (path metres), width; bidirectional
escalator   directed belt (one lane per direction), belt speed m/s, length
elevator    shaft rect (same x,z on every served floor), door side, floors[], capacity
```
### 3.2 Entering and leaving
Stairs and escalators are entered automatically by walking into a landing disc (r 1.0) while moving toward the connector (dot > 0.3). While on a connector the player is 1D: `conn = { id, s (m along path), dir }`; WASD forward/back changes `s`; strafe ignored; `x,z` follow the landing line (renderer interpolates). Reaching either end exits onto that floor's landing with `protectedT = 0.5`. Reversing is allowed anywhere.

### 3.3 Stairs
Walk speed x0.85 (3.6 m/s), sprint x0.80 (5.1 m/s); stamina rules unchanged. Length 12 m (switchback), so ~3.4 s walking. No dodge on connectors. **Ripping on stairs is allowed** between two agents on the same connector (attacker behind the target along the path, normal range and back cone; no LOS test needed). Effective floor for everything else = `s < length/2 ? a.floor : b.floor`.

### 3.4 Escalators
Belt 0.65 m/s added in belt direction. Length 10.4 m. Walking with the belt: speed + 0.65; standing: only 0.65 (16 s ride: deliberately tense); walking against: speed - 0.65 (still positive, 3.2 m/s walk, 4.5 sprint). One lane per belt, up and down belts are separate connectors of a pair. Rips allowed like stairs. No collision between agents on one connector.

### 3.5 Elevators
- Cab interior = the shaft rect (3.0x3.0 m; panoramic 3.0, freight 3.6x2.8). Capacity 4 (panoramic 6, freight 8). When the cab is at floor f with doors open, the shaft's door box on f is removed (walkable); otherwise closed. Players inside have `cab = id` and `floor` follows the cab (rounded; fractional for render).
- **Call**: tap F at the hall panel (0.3 s). Cab travels at 1.6 s/floor (panoramic 2.2). FIFO queue, deterministic.
- **Doors**: open 1.0 s, dwell 4.0 s, close 1.2 s. Boarding allowed until 0.3 s before closed. Inside, press `1-5` to select a floor (new Input `pick`); if no pick within the dwell the doors stay closed 3 s and then reopen.
- Capacity full: door box stays shut for the next boarder.
- **Shared cab**: yes, a catcher may ride with runners; rips work inside normally (cab is tiny, so it is deadly by design). Rips through open doors from the hall work (LOS on that floor).
- **Choke/escape**: when the cab leaves, nobody outside can reach occupants. Catchers outside learn only the hall floor indicator (visible within 12 m LOS of the bank) and the arrival *ding* (heard 20 m same floor, 10 m adjacent floor).
- `protectedT = 0.5` on exit. No rip hit-lock otherwise.

### 3.6 Rip, LOS, warning across floors
- Rip: same effective floor only (same connector counts as same floor). Cab occupants rip each other.
- LOS (bots, catcher sense, back-warning): same floor, per-floor AABBs only; `blocksLOS=false` solids (glass balustrades) are walkable-blocked but see-through.
- **Void sight**: two agents whose positions are both inside the same atrium `sightZone` (void rect grown 4 m) with horizontal distance <= 30 m and |floor delta| <= 2 are *seen* by each other for bot/catcher awareness and HUD (a "spotted across the atrium" cue); this never enables rips or back-warning.
- Back-warning: same effective floor only.

### 3.7 Hearing
Each agent emits sound `loud = walk 6 m, sprint 12 m, rip/struggle 14 m, elevator ding 20 m`. A listener hears it if horizontal distance <= loud x f, f = 1.0 same floor, 0.5 one floor apart, 0 beyond. Sim output: `hearCues[]` for the local player (floor, bearing, strength), used by minimap blips and audio. Bots use the same function (catchers react to cues; runners to catcher cues).

## 4. Level design brief

### 4.1 Coordinates and scale
+X east, +Z south (plan top = north = -Z), +Y up; yaw as today (0 faces -Z). Floors 96 x 64 m (x in [-48,48], z in [-32,32]), ~6,100 m2 each, 5.0 m floor-to-floor. Justification: 15 s sprint end to end, ~10 s from the atrium rail to any shop door; 5 floors = 30,000 m2 of sim map yet only ~1,200 boxes, ~450 nav nodes: cheap for 10 agents at 60 Hz. Bigger (150 m) breaks catcher search pacing; smaller feels like a store, not a mall.
Block plan: 12 x 8 cells of 8 m. `x = -48 + 8c + 4`, `z = -32 + 8r + 4`. Ring concourse is 1 cell (8 m) wide around the atrium; shops outside the ring; **service corridor** (2 m) runs inside the outer wall on every floor linking staff doors, stair cores and the freight lift, so every shop has 2 exits and the BOH ring is the shortcut network.

### 4.2 Floors (full mall)
```
Legend: U stair core, E elevator lobby+restrooms, O atrium void (rails), S plaza with sunken court,
        o entrance void (L2), . concourse, p sunken court (B1), letters = zones below
B1 (y=-5)                         L1 (y=0, ground)                  L2 (y=5)
 U M M|M M M M M M|D D x           U a a|d d d e e e|b b U           U K K|m m m n n n|F F U
 M M M|M M M M M M|D D D           a a a|d d d e e e|b b b           K K K|m m m n n n|F F F
 M M M|. . . . . .|v v v           a a a|. . . . . .|b b b           K K K|. . . . . .|F F F
 M M M|. p p p p .|T T T           f f f|. S S S S .|g g g           s s s|. O O O O .|t t t
 M M M|. p p p p .|T T T           f f f|. S S S S .|g g g           s s s|. O O O O .|t t t
 W W W|. . . . . .|Y Y Y           c c c|. . . . . .|h h h           s s s|. . . . . .|t t t
 W W W|E Q R R Q Q|Y Y Y           c c c|E i X X j j|h h h           s s s|E l o o l l|t t t
 x W W|E Q R R Q Q|Y Y U           U c c|E i X X j j|h h U           U s s|E l o o l l|t t U
L3 (y=10)                         L4 roof (y=15)
 U A A|C C C C C C|C C U           U P P|P P P P P P|P P U
 A A A|C C C C C C|C C C           P P P|P P P P P P|P P P
 A A A|. . . . . .|Z Z Z           M M M|. . . . . .|X X X
 V V V|. O O O O .|Z Z Z           M M M|. O O O O .|X X X
 V V V|. O O O O .|Z Z Z           M M M|. O O O O .|X X X
 G G G|. . . . . .|H H H           F F F|. . . . . .|F F F
 G G G|E Q Q Q Q Q|H H H           F F F|E F F F F F|F F F
 U G G|E Q Q Q Q Q|H H U           U F F|E F F F F F|F F U
```
Zones (each shop block holds 3-6 storefronts of 6-12 m width and 10-14 m depth with real interiors):
- **B1**: M **FreshMart supermarket** (L-shape, ~2,000 m2, aisles, deli, freezers); W value store + laundromat; Q/R **Metro link** concourse with ticket gates; D loading dock (service stair SS at (28,-28), freight lift E3); **T Security + Jail** (jail room centre (38,-2), 8x6 m, door west at (33.8,-2), rescue spot (30,-2), second door to the BOH corridor for guards only); Y car-park lobby; **Catcher Lounge** at south centre (R, x[-8,8], z[16,32]) with two shutter exits (east to the B1 S-pair escalator, west to E2).
- **L1**: a Department-store anchor; d K-beauty; e cafes/bakery; b electronics/mobile anchor; f bank/pharmacy/photo; g tech flagship; h shoes/accessories; c home/lifestyle; i bookstore; j convenience; **X main entrance lobby** (shutter at z=31.5, Exit Console at (0,27), Info desk, Security Monitor (stretch)); **S central plaza** with stage + Ball Rack and a 16x8 m sunken-court void (x[-8,8], z[-4,4]) looking down to B1.
- **L2**: K **kids zone + playground**; m books/stationery; n toys/hobby; F fashion; s sports/outdoor; l **jewellery & watches** (Jackpot Safe); t men/women; o double-height entrance void under the grand stair.
- **L3**: A arcade + bowling; **C cinema** (6 theatres in the north strip, lobby/box office/concessions in the NE block, projection room with `station_a`); Z karaoke/escape rooms/billiards; V Korean restaurants; G gym/spa; **Q restaurant row**; H pet/photo/games.
- **L4 rooftop**: P **rooftop garden** (open sky, pergolas, planters, 4 doors to the concourse at x = -30,-10,10,30); M management offices + staff lounge; X sky lounge/event hall; F **food court** (wraps the whole south, 96x24 m, ~300 seats, 10 stalls). Glass skylight over the atrium.
- Restrooms: 2 per floor, each a walk-through with a front and a back (BOH) door (no dead ends). Every zone has >= 2 exits by construction.
- **Atrium void**: x[-16,16], z[-8,8] on L2, L3, L4 with glass balustrades (1.1 m, solid, see-through); on L1 it is the plaza floor with the sunken court cutout to B1. Glass-roof skylight above L4 (y ~ 22 m). Panoramic lift tower stands inside the void.

### 4.3 Connectors (full mall)
Stair segment k: floor f to f+1, length 12 m. In a core centred (cx,cz): lower landing (cx + s*1.6, cz + 2.5), upper landing (cx + s*1.6, cz - 2.5), s = +1 on even f, -1 on odd f (the next segment's lower landing is on the other side of the same lobby).

| id | Type | Floors | Position |
|---|---|---|---|
| ST-NW | stairs core | B1-L4 | (-44,-28) |
| ST-SE | stairs core | B1-L4 | (44,28) |
| ST-NE | stairs core | L1-L4 | (44,-28) |
| ST-SW | stairs core | L1-L4 | (-44,28) |
| GS | grand stair (6 m wide) | L1-L2 | L1 (0,24) to L2 (0,14), length 14 |
| SS | service stair (staff door) | B1-L3 | (28,-28) |
| ESC-W1 | escalator pair | L1-L2 | x=-21 up / -22.8 down, L1 z=15 to L2 z=5 |
| ESC-W2 | escalator pair | L2-L3 | same x, L2 z=3 to L3 z=-7 |
| ESC-E1 | escalator pair | L1-L2 | x=21 up / 22.8 down, L1 z=-15 to L2 z=-5 |
| ESC-E2 | escalator pair | L2-L3 | same x, L2 z=-3 to L3 z=7 |
| ESC-N | escalator pair | L3-L4 | z=-11 up / -13 down, L3 x=-14 to L4 x=-4 |
| ESC-S | escalator pair | B1-L1 | z=11 up / 13 down, B1 x=-14 to L1 x=-4 |
| EL-1 panoramic | elevator (6, glass) | L1-L4 | (10, 6.5), door S |
| EL-2a/2b bank | elevators (4) | B1-L4 | (-21.5, 21.5) and (-21.5, 27.5), doors E (shaft sits in the E lobby) |
| EL-3 freight | elevator (8) | B1-L3 | (36,-27), door S |

Shortcuts: BOH corridor ring, staff doors between adjacent anchor shops, the SS stair. No vents.

### 4.4 Prototype slice level (L1, L2, L3)
Use the same footprint and ASCII above but only floors 1-3 (`activeFloors: [1,2,3]`). Connectors: **ST-SE** (stairs L1-L3), **ESC-W1 + ESC-W2** (one escalator pair per boundary; the "1 escalator" requirement is met by W1), **EL-1** panoramic (L1-L3). Jail for the prototype: **L1 east, block g**, a 8x6 m room centred (38,-2) with the same door/rescue rules (move to B1 later). Missions in the slice: see below. Spawns: runners L1 (-20,0),(20,0), L2 (-12,12),(12,-12), L3 (-20,-12),(20,12),(0,-12); catchers: a lounge at L1 (0,24) behind a shutter until t=25. Shops are box-room placeholders with a sign; interiors come later. Missions in the slice: `runningBall` (12 ballHide spots on L1-L3) and `holdStation` (primary L3, backup L2).

### 4.5 Level data schema (src/shared/level/types.ts)
One source of truth, two data files: `mall.geometry.ts` (sim: owner Dev 1) and `mall.dressing.ts` (renderer: owner Dev 2, no sim imports of its internals), merged by `level/index.ts` into `LevelData`; ids link them (dressing keyed by `zoneId`/`shopId`).

```ts
// src/shared/level/types.ts
export type FloorId = 0 | 1 | 2 | 3 | 4;           // 0 = B1, 4 = rooftop
export const FLOOR_H = 5;
export const floorY = (f: number) => (f - 1) * FLOOR_H;
export interface Rect { x: number; z: number; w: number; d: number }  // centre-based

export type SolidKind = "wall" | "shopfront" | "glass" | "balustrade" | "pillar" | "shelf" | "counter";
export interface Solid extends Rect { id: string; floor: FloorId; h: number; kind: SolidKind; blocksLOS: boolean }

export type GateKind = "catcherPen" | "exit" | "elevatorDoor";
export interface Gate { id: string; floor: FloorId; rect: Rect; h: number; kind: GateKind; connectorId?: string }

export interface Landing { floor: FloorId; x: number; z: number; yaw: number }
export interface StairDef { kind: "stairs"; id: string; a: Landing; b: Landing; length: number; width: number; staffOnly?: boolean }
export interface EscalatorDef { kind: "escalator"; id: string; pair: string; from: Landing; to: Landing; length: number; belt: number }
export interface ElevatorDef {
  kind: "elevator"; id: string; bank: string; shaft: Rect; doorSide: "N" | "S" | "E" | "W";
  floors: FloorId[]; capacity: number; secPerFloor: number; openSec: number; dwellSec: number; closeSec: number;
}
export type Connector = StairDef | EscalatorDef | ElevatorDef;

export interface VoidDef { id: string; floors: FloorId[]; rect: Rect; sightZone: Rect }  // floor absent on these floors; rails are Solids

export type ZoneKind = "concourse" | "shop" | "foodCourt" | "supermarket" | "cinema" | "kids" | "restroom" | "boh" | "garden" | "jail" | "lounge" | "lobby" | "plaza";
export interface Zone { id: string; name: string; floor: FloorId; rect: Rect; kind: ZoneKind }  // names feed PA hints

export type SpotKind = "ballHide" | "ballRack" | "station" | "cratePick" | "crateDrop" | "pad" | "codeConsole" | "safe" | "keyCabinet" | "selfie" | "exitConsole" | "jailRescue" | "infoDesk";
export interface Spot { id: string; kind: SpotKind; floor: FloorId; x: number; z: number; r: number; zoneId: string }

export interface Spawn { floor: FloorId; x: number; z: number; yaw: number }
export interface NavNode { id: number; floor: FloorId; x: number; z: number; zoneId?: string }  // edges auto-built from connectors + same-floor LOS

export interface LevelGeometry {
  id: string; version: number; activeFloors: FloorId[]; bounds: Rect;
  solids: Solid[]; gates: Gate[]; voids: VoidDef[]; connectors: Connector[]; zones: Zone[];
  spots: Spot[]; nav: NavNode[];
  spawns: { runner: Spawn[]; catcher: Spawn[] }; jail: { floor: FloorId; room: Rect; door: Rect; rescue: Spot; slots: Spawn[] };
}

// ---- renderer-only (mall.dressing.ts) ----
export type ShopArchetype = "fashion" | "beauty" | "electronics" | "cafe" | "restaurant" | "supermarket" | "books" | "toys" | "sports" | "jewellery" | "arcade" | "cinemaLobby" | "gym" | "kids" | "service" | "generic";
export interface SignDef { text: string; lang: "ko" | "en"; style: "neon" | "backlit" | "painted"; colour: number; w: number; h: number }
export interface PropPlacement { asset: string; x: number; z: number; y?: number; yaw: number; scale?: number; instanced?: boolean }
export interface ShopDress { shopId: string; zoneId: string; archetype: ShopArchetype; frontage: { x: number; z: number; yaw: number; w: number }; sign: SignDef; interiorLazy: boolean; props: PropPlacement[] }
export interface LightZone { zoneId: string; ambient: number; tint: number; ceilingPanels: { x: number; z: number; w: number; d: number; intensity: number }[]; realtime: number }  // realtime = max real lights
export interface MaterialSlots { floor: string; wall: string; ceiling: string; trim: string }  // ambientCG ids
export interface LevelDressing { shops: ShopDress[]; lights: LightZone[]; materialsByZone: Record<string, MaterialSlots>; hdri: string }
export interface LevelData extends LevelGeometry { dressing: LevelDressing }
```

Sim notes: `collide`/`hasLOS` get a `floor` parameter and filter `solids` by floor (a spatial hash per floor, 4 m cells); `blocksLOS=false` solids still block movement. Elevator door `Gate`s are active (solid) except while the cab is parked with doors open.

## 5. Bots (throwaway placeholders; multiplayer comes later)

Minimal only: bots exist to populate the mall and make rounds playable. They produce a normal `Input` per tick through the same path as humans. Navigation: a waypoint graph (`NavNode[]`, same-floor LOS edges plus connector edges for stairs, escalators and elevators), shortest path by Dijkstra with a precomputed next-hop table (deterministic). Runner bots wander between mission spots (optionally doing simple holds/pickups) and flee from nearby catchers along the graph; catcher bots wander the graph and chase any runner they see. Bots call elevators and press floor buttons like players. A stall watchdog teleports a stuck bot to the nearest node. No personalities, search logic or tuning targets. Sim step budget stays <= 4 ms p99 at 60 Hz with 10 agents.

## 6. Art and tech direction (semi-realistic, bright TV set)

**Look**: real mall proportions (4 m shop ceilings, 5 m floors, 8 m concourse), PBR materials, restrained palette (warm white, stone/terrazzo floors, brushed metal, wood accents) with saturated shop signage as the colour source. Bright, even, "filmed for TV" lighting; the cast supplies colour (tracksuits). Not photoreal: the target is "clean semi-real, in the vein of a modern low-poly realistic game".

**Licences checked (primary pages fetched this session unless noted)**
| Source | Result |
|---|---|
| Quaternius (quaternius.com/faq) | **VERIFIED**: each kit is CC0 or QAL; attribution not required; QAL forbids direct reselling. Use only kits marked CC0 (check each kit's licence.txt). |
| Kenney (kenney.nl/support) | **VERIFIED** CC0 ("all game assets ... public domain licensed (CC0)"). |
| ambientCG (docs.ambientcg.com/license) | **VERIFIED** CC0 1.0. |
| Poly Haven (polyhaven.com/license) | **VERIFIED** CC0. |
| Quaternius Universal Base Characters | CC0 per its Quaternius/itch pages (seen in search results, not a primary licence file): verify the pack's `license.txt` when downloading. Universal Animation Library: CC0 *suggested* only, verify. |
| MakeHuman | Core assets and exports CC0 per MakeHuman FAQ (via search); some add-on packs are CC-BY. Fallback only. |
| Mixamo | Adobe FAQ page returned 403 here; secondary sources say royalty-free for games without attribution but it is **not CC0/CC-BY** and redistribution of raw files is restricted. **Not used** unless the owner explicitly approves. |
| Poly Pizza | Terms page 404, licence is per model: only models individually marked CC0 (or CC-BY with a credit line in CREDITS.md). |
| Sketchfab | Per model only; CC0/CC-BY, record URL in CREDITS.md. Props only, never characters. |

**Characters**: one shared rigged humanoid (Quaternius Universal Base Characters, CC0) so all 10 share a skeleton and animations (Universal Animation Library if CC0 verified; otherwise retarget KayKit/Quaternius CC0 clips). Variety via per-character texture swaps (tracksuit stripes, hoodies, jeans), hair meshes (Quaternius hairstyle set) and glasses/caps; distinct hair colours and team-readable outfit accents. **Name tag**: a stiff cloth rectangle 0.26 x 0.16 m on the mid-back (deliberately larger than real so it reads at 8 m: colour + a big bold glyph, text legible within 3 m), with the existing tear animation. Budgets: <= 12k tris LOD0 (< 15 m), 4k LOD1, one 1024 texture per cast member, shared 60-bone skeleton.
**Environment**: ~12 shared tileable ambientCG materials (1K, KTX2) reused across the whole mall; trim sheets for shop fronts; Kenney/Quaternius/Poly Haven props instanced; signs are emissive textured quads (canvas or SVG-to-texture, Hangul + Latin) with bloom.
**Lighting (fake GI, cheap)**: one Poly Haven interior HDRI via PMREM for ambient; per-zone ambient tint/intensity from `LightZone`, blended by the player's zone; emissive ceiling-light panels (additive glow cards) instead of real lights; **<= 6 real-time lights** near the camera, shadows only from one skylight directional over the atrium (plus the N8AO already in the chain); baked vertex-colour AO from a build script is a stretch.
**Performance budget** (mid laptop iGPU, 1080p, 60 fps, pixel ratio <= 1.5): <= 350 draw calls, <= 800k triangles, <= 200 MB texture memory. Techniques: render only the **current floor, plus the floors above/below when the player is on a connector or inside an atrium sightZone**; per-zone shop interior meshes created lazily when the player is on that floor within ~30 m; instancing for racks/chairs/tables; LOD on characters; merged static geometry per floor per zone.
**Download**: first playable <= 25 MB gzip (core + L1-L3 + characters), full mall streamed <= 60 MB total (meshopt + KTX2 via `tools/optimize-assets.mjs`). Loading screen: show-style "mall opening" card with a real progress bar (assets + level build).

## 7. UI/UX and api.ts changes (Dev 3 owns; this is the contract)

UI: mission cards (max 3 pinned) + Tab mission board; code digits strip; floor badge and a **stacked floor minimap** (current floor large, side stack of floor chips with teammate dots; catchers shown only if seen/heard); objective beacons (on-floor diamond, off-floor screen-edge arrow with floor label); elevator panel (1-5 floor buttons, shown while in a cab); ripped runners spectate teammates (Q/E to cycle) with a "break us out" hint; show-style intro (cast cards, mission slip flip) and outro (GOLD / SILVER / CATCHERS); first-time one-line tooltip per mission kind. No separate tutorial level.

```ts
// src/client/api.ts additions (Dev 3 merges in Stage 0; all additive)
import type { MissionKind, MissionStatus, ItemKind } from "../shared/missions/types";
import type { LevelData, FloorId } from "../shared/level/types";

export type AnimState = "idle" | "walk" | "run" | "rip" | "struggle" | "dodge" | "stunned" | "out" | "interact" | "carry" | "ride";

export interface PlayerView {            // new fields appended to the existing ones
  floor: FloorId; y: number;             // y = derived render height in metres
  carry: ItemKind | "jailKey" | null; carryColour: number;
  onConnector: string | null; inCab: string | null;
  interacting: boolean;
}
export interface MissionHud { id: string; kind: MissionKind; title: string; blurb: string; icon: string; status: MissionStatus; progress: number; floor: FloorId | null; x: number | null; z: number | null; pinned: boolean }
export interface CueView { floor: FloorId; x: number; z: number; strength: number; kind: "step" | "rip" | "ding" | "siren" | "pulse" }
export interface HudView {               // appended
  floor: FloorId; digits: (number | null)[]; jailed: number; catchersReleasedIn: number;
  missions: MissionHud[]; cues: CueView[]; boost: boolean; interactProgress: number; carryLine: string;
  cab: { id: string; floor: number; doors: "open" | "closed" | "moving"; occupants: number } | null;
  pa: string | null; role: "runner" | "catcher";
}
export interface Snapshot {              // appended
  items: { id: string; kind: ItemKind; floor: FloorId; x: number; z: number; loose: boolean; colour: number }[];
  cabs: { id: string; floorF: number; doors: "open" | "closed" | "moving" }[];
}
export type FxEvent = FxEvent_Existing
  | { type: "missionOpen" | "missionDone"; id: string }
  | { type: "itemPickup" | "itemDrop"; item: string; by: string }
  | { type: "digit"; index: number }
  | { type: "alarm"; floor: FloorId; x: number; z: number }
  | { type: "elevatorDing"; id: string; floor: FloorId }
  | { type: "jailbreak" } | { type: "pa"; text: string; floor: FloorId | null };
type FxEvent_Existing = never; // replace with the existing union members when merging

export interface RenderApi {             // appended
  buildLevel(level: LevelData): Promise<void>;       // replaces buildArena for mode "mall"
  setVisibleFloors(floors: FloorId[]): void;         // session computes from player floor/connector/atrium
  setCamera(p: { x: number; y: number; z: number; yaw: number; pitch: number; lookBack: boolean; offset: { x: number; y: number; roll: number } }): void; // unchanged, y is now meaningful
}
export interface UiApi { showMenu(): Promise<{ mode: "mall" | string; role: "runner" | "catcher" }>; }
// Input (src/shared/types.ts) additions: interact: boolean; pick: 0 | 1 | 2 | 3 | 4 | 5; boost: boolean;
```
Notes: the `FxEvent_Existing` placeholder is only to keep this doc self-contained; Dev 3 writes the real union (existing members plus the new ones). `Mode` gains `"mall"`.

## 8. Work breakdown (3 devs, strict file ownership)

| Dev | Owns | Delivers |
|---|---|---|
| **Dev 1: Sim + level + missions + minimal bots** | `src/shared/**` (including new `level/`, `missions/`, `connectors.ts`, `nav.ts`, `bots.ts`, tests) | per-floor collision/LOS, connectors (stairs, escalator, elevator state machine), missions (all 8 kinds, slice first 2), jail/win rules, hearing cues, bot nav (next-hop table), `mall.geometry.ts`, `level/index.ts` merge |
| **Dev 2: World + characters** | `src/client/render/**`, `src/client/characters/**`, `public/assets/**`, `src/shared/level/mall.dressing.ts` (the one exception inside shared) , `tools/**` | `buildLevel` from `LevelData`, per-floor visibility, shop fronts/signage, materials, lighting zones, glass rails, connector meshes + animation (belts, cab), characters with carry/interact/ride anims and tags, CREDITS.md entries |
| **Dev 3: Integration + UI + audio + juice** | `src/client/session.ts`, `input.ts`, `api.ts`, `modules.ts`, `main.ts`, `src/client/ui/**`, `audio/**`, `juice/**`, `index.html`, `tests/e2e/**` | api.ts additions (sec 7), session floors/cab/connector view-building, input (`F`, `1-5`, `B`), mission HUD, minimap stack, menu role toggle + legacy hiding, PA/alarm/elevator ding audio, spectate, intro/outro |

Dev 1 and Dev 3 agree the `Input`/`World` field names via this doc; Dev 1 exports `createMallWorld()` and a `getMissionHud(world, meId)` selector so Dev 3 never reads sim internals.

**Stage 0 (first)**: Dev 3 commits api.ts additions with stubs; Dev 1 commits `level/types.ts` and `missions/types.ts` from this doc; Dev 2 runs a harness against fake `LevelData`.
**Stage 1: first playable slice** (sec 4.4): L1-L3, ST-SE, ESC-W1/W2, EL-1, 10 agents (3 catcher bots, you + 6 runner bots), missions `runningBall` + `holdStation`, win by ESCAPE/SURVIVE/CATCHERS, box-room shops with signs, placeholder characters from M1 (new carry/ride anims later). Done when a full 8-minute bot-vs-bot round runs with the human playing and nobody gets stuck.
**Stage 2** (full design target): all 8 missions, B1 and L4, all connectors (6 stair cores + grand + service, 6 escalator pairs, 4 cabs), PA/intel, Spot Hop, jail on B1.
**Stage 3**: art pass (shop interiors, characters, lighting) and tuning by feel.

**Acceptance (per dev, brief)**: Dev 1: same seed gives same world after N steps; sim stays DOM-free; legacy tests stay green. Dev 2: slice holds ~60 fps with 10 agents on a mid laptop and renders only the visible floors. Dev 3: menu to results flow works, a runner can complete a mission and see digits, spectate works after a rip.

**Risks (by severity)**: (1) perf of the multi-floor render on iGPUs: floor visibility + lazy interiors from day 1; (2) cab/stairs edge cases (stuck players, boarding races): keep them 1D/deterministic and test with bots early; (3) bots stalling on connectors: stall watchdog (teleport to nearest node after 8 s); (4) semi-realistic characters from CC0 may look stylised: accept, polish later; (5) level data volume: author a coarse geometry first and add dressing per shop.

**Definition of done for the prototype**: it builds and the legacy tests still pass; a 3-floor slice is playable end to end by a human (missions, connectors, jail, win/lose); a bot-only round finishes without stalls on a few seeds; screenshots of each floor exist. Full-mall DoD is deferred.
