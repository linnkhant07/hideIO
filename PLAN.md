# hideIO — Running Man name tag ripping (이름표 떼기) in 3D

## Research findings (4 agents; namu.wiki/Fandom blocked, so much is secondhand)

**Confirmed / likely**
- Tag is worn on the BACK, Velcro-style; must be torn off. Everyone (cast, guests) wears one.
- Torn tag = out immediately. Eliminated players go to a holding "jail" and may not interfere or talk to survivors until the round ends.
- Early rule variant: a player who ripped a tag once had to stand at an "out" spot (pause penalty).
- Revive variant: a survivor finds the torn tag and reattaches it to the eliminated player.
- Free-for-all = last tag standing wins (Ep 42, 175, 195, 217). Team versions: one-sided chasers (chasers can't be eliminated), team-kill (chasers ripping each other are out), 1vN (Ep 19 Kim Jong-kook vs 9), zombie conversion (Ep 98: ripped humans become zombies), hiders must reach a final location (Ep 224).
- Spy variant (Ep 60, 140, 265, 449): hidden role; spy wins by being last with a tag.
- Special tags: name-a-target tags, tags that knock out the ripper, 2-life tags, numbered tags (only rip same number; wrong guess = yellow then red card, 2016-01-24).
- Water gun to wet tags (Yoo-mes Bond), missions before the ripping phase that hand out advantages/handicaps (Ep 285).
- Arenas: real big buildings — malls, department stores, supermarkets, universities, schools, hospitals, office towers, theme parks. Multi-floor, corridors, stairs.
- Dynamics: Kim Jong-kook is the usual target; alliances and betrayals (Song Ji-hyo, Gary, Kwang-soo) are the heart of the fun.

**Unknown (design assumptions, marked ASSUMED in code)**
- Exact tag size, whether holding/covering your own tag is a foul, falling-off tags, match length (Ep 9 = 1 hour limit), body parts allowed to rip.

## Design decisions
- Mode 1 (MVP): free-for-all, last tag standing. Player + bots in a multi-floor "department store".
- Rip = get behind target, hold E near their back; a tag-rip is instant-ish but needs a short grab (~0.35 s) so a turn-around can save you. ASSUMED.
- First person: you can't see your own back — that's the tension. Hold Q for look-behind.
- Eliminated → jail/spectate; no helping (confirmed rule).
- Later: teams/alliances, one-sided chaser mode, spy role, special tags, missions, zombie mode, hospital/school maps.

## Tech
Vite + TypeScript + Three.js. Pure game logic in `src/shared` (no DOM/three) so a Colyseus server can run it later. Milestones: M0 walk in building + bots, M1 ripping/elimination/win, M2 Colyseus multiplayer, M3 Running Man polish.

## Status: game modes (implemented in src/shared/game.ts, pick from the start menu)
| Mode | Source in research | Rules as built |
|---|---|---|
| Free-for-all | Ep 42/175/195 | last tag standing; 6 min limit |
| One-sided chasers | 일방룰 | 3 chasers can't be ripped, hiders can't rip; hiders win on timer (150s) |
| 1 vs All | Ep 19 | you are the lone chaser (slightly faster) vs 9 hiders; 300s |
| Team battle + revive | Ep 84 team-kill + revive rule | Red vs Blue; ripping a teammate eliminates the ripper; torn tags drop, teammates carry them into the jail to revive (3s protection) |
| Zombie parent | Ep 98 | zombies convert humans (not eliminate); humans win only by ripping the parent; 180s |
| Spy | Ep 60/140/265 | hidden spy; spy wins as last tag (or surviving 300s); innocents win by ripping the spy |
| Special tags | Baidu wiki, 2016 strategy race | secret DOUBLE (2 rips) and TRAP (ripper is out) tags |

Not yet built: mission phase, extra maps (hospital/school), numbered tags with yellow/red cards, multiplayer.
Balance is tuned only against bots (zombie: humans won 9/30 bot-only; chasers beat bot hiders quickly) — needs human playtesting.
