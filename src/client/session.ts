// Session: owns the world, runs the fixed 60 Hz sim, and wires the five modules together.
// Per frame: input -> step() (dt scaled by juice) -> events -> FxEvent fan-out -> Snapshot -> characters/ui/audio -> camera -> render.
import { botInput } from "../shared/bots";
import { T } from "../shared/config";
import { createWorld, eliminate, ripperOf, step, threatOf } from "../shared/sim";
import { createMallWorld } from "../shared/mall";
import { cabViews, getMallHud, playerView, visibleItems } from "../shared/mallView";
import type { FloorId, LevelData } from "../shared/level/types";
import type { MallFx } from "../shared/mallTypes";
import type { GameEvent, Input, Mode, Player, World } from "../shared/types";
import type { AnimState, FxEvent, HudView, Modules, PlayerView, Snapshot } from "./api";
import { toHudBearing } from "./bearing";
import type { CharactersModule } from "./characters";
import { createInput, type HumanInput } from "./input";
import type { JuiceExtras } from "./juice";
import type { RenderExtras } from "./render";
import type { UiExtras } from "./ui";
import { subscribeSettings } from "./ui/settings";

const ME = "me";
const DT = 1 / 60;
const EYE = 1.55;
const MAX_REACTION_WAIT = 2.2; // s: never hold the results screen longer than this behind the elimination reaction
const NAMES = ["Yoo Jae-suk", "Kim Jong-kook", "Haha", "Song Ji-hyo", "Ji Suk-jin", "Lee Kwang-soo", "Gary", "Jeon So-min", "Yang Se-chan"];

interface SessionDebug {
  forceLock(): void;              // headless browsers cannot take pointer lock: pretend we have it
  eliminateMe(): void;            // jail the local player now
  endRound(meWins: boolean): void; // finish the round immediately
  openPause(): void;
}

export interface SessionOpts { canvas: HTMLCanvasElement; seed: number; autoplay: boolean; debug: boolean; mode?: Mode; onError?: (e: unknown) => void }

export interface Session {
  start(): Promise<void>;
  readonly world: World | null;
  readonly snapshot: Snapshot | null;
  readonly roundOver: boolean;
  /** Arena + characters loaded and two frames presented (a lobby backdrop counts while the menu is open). */
  readonly ready: boolean;
  readonly menuOpen: boolean;
  readonly paused: boolean;
  readonly debug: SessionDebug | null; // only with ?debug=1
  fastForward(seconds: number): void; // run the sim synchronously (tests / QA), bots only
  dispose(): void;
}

export function createSession(m: Modules, opts: SessionOpts): Session {
  const { render: renderApi, ui: uiApi, juice: juiceApi, audio } = m;
  const render = renderApi as Partial<RenderExtras> & Modules["render"];
  const ui = uiApi as Modules["ui"] & Partial<UiExtras>;
  const juice = juiceApi as Modules["juice"] & Partial<JuiceExtras>;
  const characters = m.characters as Modules["characters"] & Partial<Pick<CharactersModule, "ready">>;
  const input: HumanInput | null = opts.autoplay ? null : createInput(opts.canvas);
  let world: World | null = null;
  let mode: Mode = opts.mode ?? "mall";
  let role: "runner" | "catcher" = "runner";
  let lastPa: string | null = null, spectateId: string | null = null;
  let snapshot: Snapshot | null = null;
  let acc = 0, last = 0, raf = 0, ended = false, spectateIdx = 0, seenSpace = 0, round = 0, frames = 0;
  // pause bookkeeping: the sim steps only when none of these hold
  let paused = true, loading = true, introActive = false, pauseOpen = false, lobby = true, menuOpen = false, forcedLock = false;
  let loaded = false, builtMode: Mode | null = null, buildingArena = false;
  let introShown = false, endQueued = false, overT = 0, orbitAngle = 0, hiddenId: string | null = null;
  let prev = new Map<string, { x: number; z: number }>();
  let knownDropped = new Set<string>();
  const overlay = makeOverlay();
  const locked = () => forcedLock || !!input?.locked;

  const nameOf = (id: string) => world!.players.find((p) => p.id === id)?.name ?? id;
  const viewOffset = () => (input?.lookBack && world?.players.find((p) => p.id === ME)?.alive ? Math.PI : 0);

  function makeWorld(seed: number) {
    endQueued = false;
    const names = [{ id: ME, name: "YOU", isBot: opts.autoplay }, ...NAMES.map((n, i) => ({ id: "bot" + i, name: n, isBot: true }))];
    world = mode === "mall" ? createMallWorld(names, seed, { humanRole: role }) : createWorld(mode, names, seed);
    lastPa = null; spectateId = null;
    if (world.mall) ui.setLevel?.(world.mall.level);
    prev = new Map(); knownDropped = new Set(); acc = 0; ended = false; overT = 0; introShown = false; spectateIdx = 0;
    for (const p of world.players) prev.set(p.id, { x: p.x, z: p.z });
  }
  function startRound(seed: number) {
    round++; paused = true; loading = true; introActive = false; pauseOpen = false; lobby = false;
    makeWorld(seed);
    input?.reset(); seenSpace = input?.spaceCount ?? 0;
    dispatch({ type: "roundStart" });
  }

  /** The one place that decides whether the sim may run. */
  function syncPaused() {
    paused = loading || introActive || pauseOpen || lobby || (!!input && !locked());
  }

  function inputsFor(w: World): Map<string, Input> {
    const m = new Map<string, Input>();
    for (const p of w.players) {
      if (!p.alive) continue; // jailed players are never stepped
      m.set(p.id, p.id === ME && input ? input.sample() : botInput(w, p, DT));
    }
    return m;
  }

  function checkOver(w: World) {
    if (w.over && !ended) { ended = true; overT = 0; dispatch({ type: "roundEnd", winText: w.winText, winners: w.winners }); }
  }

  function fixedStep(w: World) {
    for (const p of w.players) { const q = prev.get(p.id)!; q.x = p.x; q.z = p.z; }
    step(w, inputsFor(w), DT);
    for (const ev of w.events) for (const fx of toFx(ev)) dispatch(fx);
    if (w.mall) for (const f of w.mall.fx) for (const fx of mallFx(f)) dispatch(fx);
    for (const d of w.dropped) if (!knownDropped.has(d.owner)) { knownDropped.add(d.owner); characters.spawnDroppedTag(d.owner, d.x, d.z); }
    for (const o of knownDropped) if (!w.dropped.some((d) => d.owner === o)) knownDropped.delete(o);
    checkOver(w);
  }

  function mallFx(f: MallFx): FxEvent[] {
    switch (f.type) {
      case "released": return [{ type: "caption", text: "CATCHERS RELEASED!", tone: "hype" }];
      case "tagged": return [];
      case "pa": lastPa = f.text; return [f];
      case "missionDone": return [f, { type: "caption", text: "MISSION COMPLETE!", tone: "hype" }];
      default: return [f];
    }
  }

  // events from the sim -> api FxEvent list
  function toFx(e: GameEvent): FxEvent[] {
    const out: FxEvent[] = [];
    const pos = { x: e.x ?? 0, z: e.z ?? 0 };
    const cap = (text: string, tone: "info" | "hype" | "betray") => out.push({ type: "caption", text, tone });
    switch (e.type) {
      case "ripStart": out.push({ type: "ripStart", attacker: e.attacker, victim: e.victim }); break;
      case "ripStaged": out.push({ type: "ripStaged", attacker: e.attacker, victim: e.victim, stage: e.stage! }); break;
      case "ripWhiff": out.push({ type: "ripWhiff", attacker: e.attacker }); break;
      case "dodge": out.push({ type: "dodge", id: e.attacker }); break;
      case "struggle": out.push({ type: "struggle", victim: e.victim }); break;
      case "warn": if (e.victim === ME) out.push({ type: "warn", level: e.level!, dist: e.dist!, bearing: toHudBearing(e.bearing!, viewOffset()) }); break;
      case "rip":
        out.push({ type: "ripSuccess", attacker: e.attacker, victim: e.victim, ...pos });
        out.push({ type: "eliminated", id: e.victim, by: e.attacker });
        cap(`${nameOf(e.attacker)} ripped ${nameOf(e.victim)}'s tag!`, "hype"); break;
      case "damage":
        out.push({ type: "ripSuccess", attacker: e.attacker, victim: e.victim, ...pos });
        cap(`${nameOf(e.attacker)} tore ${nameOf(e.victim)}'s DOUBLE tag halfway!`, "hype"); break;
      case "trap":
        out.push({ type: "ripSuccess", attacker: e.attacker, victim: e.victim, ...pos });
        out.push({ type: "eliminated", id: e.attacker, by: e.victim });
        cap(`${nameOf(e.attacker)} ripped a TRAP tag and is out!`, "betray"); break;
      case "friendly":
        out.push({ type: "eliminated", id: e.attacker, by: null });
        cap(`${nameOf(e.attacker)} ripped a teammate's tag and is out!`, "betray"); break;
      case "convert":
        out.push({ type: "ripSuccess", attacker: e.attacker, victim: e.victim, ...pos });
        cap(`${nameOf(e.attacker)} turned ${nameOf(e.victim)} into a zombie!`, "hype"); break;
      case "pickup": cap(`${nameOf(e.attacker)} picked up ${nameOf(e.victim)}'s torn tag`, "info"); break;
      case "revive": cap(`${nameOf(e.attacker)} revived ${nameOf(e.victim)}!`, "hype"); break;
    }
    return out;
  }

  function dispatch(e: FxEvent) {
    juice.onEvent(e); audio.onEvent(e);
    ui.onEvent?.(e);
    if (e.type === "caption") ui.caption(e.text, e.tone);
    switch (e.type) {
      case "ripStart": characters.playOneShot(e.attacker, "rip"); break;
      case "dodge": characters.playOneShot(e.id, "dodge"); break;
      case "ripWhiff": characters.playOneShot(e.attacker, "stunned"); break;
      case "struggle": characters.playOneShot(e.victim, "struggle"); break;
      case "eliminated": characters.playOneShot(e.id, "out"); break;
      default: break;
    }
  }

  function animOf(w: World, p: Player, speed: number): AnimState {
    if (!p.alive) return "out";
    if (p.dodgeT > 0) return "dodge";
    if (p.recoverT > 0) return "stunned";
    if (ripperOf(w, p)) return "struggle";
    if (p.ripTarget) return "rip";
    if (p.conn || p.cab) return "ride";
    if (p.interacting) return "interact";
    if (speed > T.walkSpeed * p.speedMul * 1.1) return "run";
    if (p.item && speed < T.walkSpeed * p.speedMul * 1.1) return "carry";
    return speed > 0.3 ? "walk" : "idle";
  }

  function roleLine(w: World, me: Player): string {
    if (!me.alive) return "OUT, jailed. Space / E: next player";
    const carry = me.carry ? `  ·  Carrying ${nameOf(me.carry)}'s tag → run into the JAIL!` : "";
    switch (w.mode) {
      case "mall": return me.role === "chaser" ? "CATCHER: rip runner tags (E). Runners are racing for the 5-digit code" : "RUNNER: missions give code digits. F = interact. Don't get ripped!";
      case "oneSided": return me.role === "chaser" ? "CHASER — can't be ripped" : "HIDER — survive! Chasers are red";
      case "oneVsAll": return "You are the lone CHASER — rip all hiders (you're a bit faster)";
      case "teams": return `Team ${me.team === 1 ? "RED" : "BLUE"} — don't rip teammates!${carry}`;
      case "zombie": return me.role === "zombie" ? "You're a ZOMBIE — convert humans" : "HUMAN — rip the dark-green PARENT zombie's back!";
      case "spy": return me.role === "spy" ? "You are the SPY — be the last tag standing" : "Innocent — one player is the SPY. Rip the spy!";
      case "specials": return me.tagType === "double" ? "Your tag is DOUBLE (2 lives)" : me.tagType === "trap" ? "Your tag is a TRAP — whoever rips it is out!" : "Your tag is normal. Others may be DOUBLE or TRAPS...";
      default: return "Protect your back!";
    }
  }

  function buildSnapshot(w: World, alpha: number): Snapshot {
    const me = w.players.find((p) => p.id === ME)!;
    const players: PlayerView[] = w.players.map((p) => {
      const q = prev.get(p.id)!;
      const speed = Math.hypot(p.vx, p.vz);
      const live = p.alive && q;
      return {
        id: p.id, name: p.name, x: live ? q.x + (p.x - q.x) * alpha : p.x, z: live ? q.z + (p.z - q.z) * alpha : p.z,
        yaw: p.id === ME && input && p.alive ? input.yaw : p.yaw, speed, anim: animOf(w, p, speed),
        alive: p.alive, tagOn: p.tagOn, tagTear: p.tearProgress, team: p.team, role: p.role, tagType: p.tagType,
        isMe: p.id === ME, ripTargetId: p.ripTarget, protectedT: p.protectedT,
        ...(w.mall ? playerView(w, p) : { floor: 1 as FloorId, y: 0, carry: null, carryColour: 0, onConnector: null, inCab: null, interacting: false }),
      };
    });
    const th = threatOf(w, me);
    const hud: HudView = {
      mode: w.mode, time: w.time, timeLimit: w.timeLimit, aliveCount: w.players.filter((p) => p.alive).length, total: w.players.length,
      stamina: me.stamina, dodgeCd: 1 - me.dodgeCd / T.dodgeCd, ripProgress: Math.min(1, me.ripProgress / T.ripTime),
      threat: th ? { dist: th.dist, bearing: toHudBearing(th.bearing, viewOffset()) } : null, roleLine: roleLine(w, me),
      floor: me.floor, digits: [], jailed: 0, catchersReleasedIn: 0, missions: [], cues: [], boost: false, interactProgress: 0, carryLine: "", cab: null, pa: null, role: me.role === "chaser" ? "catcher" : "runner",
    };
    if (w.mall) {
      const mh = getMallHud(w, ME);
      Object.assign(hud, mh, { pa: lastPa });
      const runners = w.players.filter((p) => p.role === "hider");
      hud.aliveCount = runners.filter((p) => p.alive).length; hud.total = runners.length;
      if (mh.exitProgress > 0.001) hud.carryLine = `OPENING THE EXIT ${Math.round(mh.exitProgress * 100)}%`;
    }
    return {
      t: w.time, players, dropped: w.dropped.map((d) => ({ owner: d.owner, x: d.x, z: d.z })), hud,
      items: w.mall ? visibleItems(w) : [], cabs: w.mall ? cabViews(w) : [], spectating: spectateId,
    };
  }

  /** Hide exactly one body (the one the first-person camera sits in); un-hide the previous. */
  function hideBodyOf(id: string | null) {
    if (hiddenId === id) return;
    if (hiddenId) characters.setHidden(hiddenId, false);
    if (id) characters.setHidden(id, true);
    hiddenId = id;
  }

  function present(rawDt: number, alpha: number) {
    const w = world!;
    const me = w.players.find((p) => p.id === ME)!;
    snapshot = buildSnapshot(w, alpha);
    characters.sync(snapshot.players, rawDt);
    const react = juice.reaction?.();
    if (lobby) { // slow orbit over the arena behind the menu
      orbitAngle += rawDt * 0.15;
      hideBodyOf(null);
      render.setOrbit?.({ x: 0, z: 0, radius: 16, height: 9, angle: orbitAngle, lookY: 1 });
    } else if (react?.active) { // elimination reaction / final rip: orbit the action
      orbitAngle += rawDt * 1.5;
      hideBodyOf(null);
      const f = snapshot.players.find((p) => p.id === react.victim);
      const live = react.x !== 0 || react.z !== 0 || !f;
      render.setOrbit?.({ x: live ? react.x : f!.x, z: live ? react.z : f!.z, radius: 2.6, height: 1.6, angle: orbitAngle });
    } else {
      render.setOrbit?.(null);
    }
    // camera: first person on me, or on a spectated survivor once I'm out
    let focus = snapshot.players.find((p) => p.isMe)!;
    if (!me.alive) {
      let alive = snapshot.players.filter((p) => p.alive && (!w.mall || p.role === me.role));
      if (!alive.length) alive = snapshot.players.filter((p) => p.alive);
      if (input && input.spaceCount !== seenSpace) { spectateIdx++; seenSpace = input.spaceCount; }
      if (alive.length) { spectateIdx %= alive.length; focus = alive[spectateIdx]; spectateId = focus.id; }
    } else spectateId = null;
    snapshot.spectating = spectateId;
    if (w.mall) render.setVisibleFloors?.(visibleFloors(w.mall.level, focus));
    if (!lobby && !react?.active) hideBodyOf(focus.id);
    const yaw = focus.isMe && input ? input.yaw : focus.yaw;
    const pitch = focus.isMe && input ? input.pitch : 0;
    ui.setPitch?.(pitch);
    render.setCamera({ x: focus.x, y: focus.y + EYE, z: focus.z, yaw, pitch, lookBack: !!input?.lookBack && me.alive, offset: juice.cameraOffset() });
    if (!lobby) ui.update(snapshot);
    audio.update(snapshot);
    if (!buildingArena) { render.render(rawDt); if (loaded) frames++; }
  }

  // ---------- round flow ----------
  function fail(e: unknown) { console.error(e); opts.onError?.(e); }

  async function ensureArena() {
    if (builtMode === mode) return;
    // the arena is mode-independent in M1, so this only runs once; if it ever rebuilds we stop presenting meanwhile
    buildingArena = true;
    try { if (mode === "mall" && world?.mall && typeof render.buildLevel === "function") await render.buildLevel(world.mall.level); else await render.buildArena(mode); builtMode = mode; } finally { buildingArena = false; }
  }
  async function preload() {
    await ensureArena();
    await characters.ready; // optional: absent on stub characters
    loaded = true;
  }

  async function endRound() {
    if (opts.autoplay || !world) return;
    const myRound = round;
    document.exitPointerLock();
    const w = world, me = w.players.find((p) => p.id === ME)!;
    ui.hideHud?.();
    const oc = w.mall?.outcome;
    const head = oc === "escape" ? "GOLD! THE EXIT OPENS" : oc === "survive" ? "SILVER, SURVIVED" : oc === "catchers" ? "CATCHERS WIN" : null;
    const text = head ? `${head} — ${w.winText}` : w.winners.includes(ME) ? `YOU WIN — ${w.winText}` : w.winText;
    const choice = await ui.showResult(text, w.mall ? {
      digits: w.mall.digits, jailed: w.players.filter((p) => p.role === "hider" && !p.alive).length, rips: me.stats.rips, survivedSec: Math.round(w.time),
    } : {
      rips: me.stats.rips, dodges: me.stats.dodges, struggles: me.stats.struggles, survivedSec: Math.round(w.time),
    });
    if (myRound !== round) return;
    if (choice === "again") { startRound(opts.seed + round); await beginPlay(); } else { await menuAndPlay(); }
  }

  /** Round world exists and is paused: load, then wait for the player (lock) before the sim runs. */
  async function beginPlay() {
    const myRound = round;
    await ensureArena(); await characters.ready;
    if (myRound !== round) return;
    loaded = true; loading = false;
    if (input) { overlay.show("Click to play"); input.requestLock(); } else syncPaused();
    syncPaused();
  }
  async function menuAndPlay() {
    if (!opts.autoplay) {
      menuOpen = true; ui.hideHud?.();
      try { const r = await ui.showMenu(); mode = r.mode; role = r.role; } finally { menuOpen = false; }
    }
    startRound(opts.seed + round);
    await beginPlay();
  }

  function openPause() {
    if (!input || !world || world.over || ended || loading || lobby || pauseOpen) return;
    pauseOpen = true; syncPaused(); overlay.hide();
    const myRound = round;
    const open = ui.showPause ?? (() => Promise.resolve<"resume" | "menu">("resume"));
    void open.call(ui).then(async (r) => {
      pauseOpen = false;
      if (myRound !== round) return;
      if (r === "menu") { ui.hideHud?.(); document.exitPointerLock(); round++; ended = true; await menuAndPlay(); return; }
      syncPaused();
      input.requestLock();
      setTimeout(() => { if (!locked() && !pauseOpen && myRound === round && !world?.over) { overlay.show("Click to resume"); syncPaused(); } }, 350);
    }).catch(fail);
  }

  function onLockChange(isLocked: boolean) {
    if (isLocked) {
      overlay.hide();
      if (!world || loading || lobby) return;
      if (!introShown) {
        introShown = true; introActive = true; syncPaused();
        const done = () => { introActive = false; syncPaused(); };
        if (ui.intro) ui.intro().then(done, done); else done();
      } else syncPaused();
    } else if (world && !world.over && !ended && !loading && !lobby) { syncPaused(); openPause(); }
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const raw = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
    const scale = juice.update(raw);
    const w = world;
    if (!w) return;
    if (!paused && !w.over) {
      acc += raw * scale;
      while (acc >= DT && !w.over) { fixedStep(w); acc -= DT; }
    }
    present(raw, paused ? 1 : acc / DT);
    if (w.over && ended) { // let the elimination reaction / slow-mo play out before the results screen
      overT += raw;
      if (!endQueued && !lobby && (!(juice.reaction?.().active) || overT >= MAX_REACTION_WAIT)) { endQueued = true; void endRound().catch(fail); }
    }
  }
  const unsubs: (() => void)[] = [];
  if (input) {
    unsubs.push(subscribeSettings((st) => { input.sensitivity = 0.0022 * st.sensitivity; }));
    input.onLockChange(onLockChange);
    overlay.onClick(() => input.requestLock());
  }
  const onVis = () => { last = performance.now(); if (document.hidden) openPause(); };
  document.addEventListener("visibilitychange", onVis);
  const onResize = () => render.resize();
  const onUnlockAudio = () => audio.unlock();

  const debug: SessionDebug | null = opts.debug ? {
    forceLock() { forcedLock = true; onLockChange(true); },
    eliminateMe() {
      const w = world; if (!w) return;
      const me = w.players.find((p) => p.id === ME)!;
      const { x, z } = me;
      eliminate(w, me); for (const fx of toFx({ type: "rip", attacker: "bot0", victim: ME, x, z })) dispatch(fx);
    },
    endRound(meWins) {
      const w = world; if (!w) return;
      w.over = true; w.winners = meWins ? [ME] : ["bot0"]; w.winText = meWins ? "You are the last tag standing!" : `${NAMES[0]} wins!`;
      checkOver(w);
    },
    openPause() { openPause(); },
  } : null;

  return {
    async start() {
      await render.init(opts.canvas);
      unsubs.push(subscribeSettings((st) => { render.setQuality(st.quality); render.setReduceMotion?.(st.reduceShake); }));
      addEventListener("resize", onResize);
      addEventListener("pointerdown", onUnlockAudio, { once: true }); addEventListener("keydown", onUnlockAudio, { once: true });
      makeWorld(opts.seed); // lobby backdrop (characters + arena behind the menu); replaced when a round starts
      lobby = !opts.autoplay;
      last = performance.now();
      raf = requestAnimationFrame(frame);
      const ready = preload();
      if (opts.autoplay) { await ready; await menuAndPlay(); }
      else { void menuAndPlay().catch(fail); await ready; }
    },
    get world() { return world; },
    get snapshot() { return snapshot; },
    get roundOver() { return !!world?.over; },
    get ready() { return loaded && frames >= 2 && !!world; },
    get menuOpen() { return menuOpen; },
    get paused() { return paused; },
    debug,
    fastForward(seconds: number) {
      const w = world; if (!w) return;
      for (let t = 0; t < seconds && !w.over; t += DT) fixedStep(w);
      for (const p of w.players) { const q = prev.get(p.id)!; q.x = p.x; q.z = p.z; }
    },
    dispose() {
      cancelAnimationFrame(raf); input?.dispose(); unsubs.forEach((u) => u());
      document.removeEventListener("visibilitychange", onVis); removeEventListener("resize", onResize);
      removeEventListener("pointerdown", onUnlockAudio); removeEventListener("keydown", onUnlockAudio); overlay.dispose();
    },
  };
}

/** Floors the renderer must draw: own floor, both ends of a connector, cab span, and atrium sightlines. */
function visibleFloors(lv: LevelData, f: PlayerView): FloorId[] {
  const set = new Set<number>([f.floor]);
  if (f.onConnector) {
    const c = lv.connectors.find((q) => q.id === f.onConnector);
    if (c?.kind === "stairs") { set.add(c.a.floor); set.add(c.b.floor); }
    else if (c?.kind === "escalator") { set.add(c.from.floor); set.add(c.to.floor); }
  }
  const yf = f.y / 5 + 1; set.add(Math.floor(yf)); set.add(Math.ceil(yf));
  for (const v of lv.voids) {
    const r = v.sightZone;
    if (Math.abs(f.x - r.x) <= r.w / 2 && Math.abs(f.z - r.z) <= r.d / 2) for (const vf of v.floors) if (Math.abs(vf - f.floor) <= 2) set.add(vf);
  }
  return [...set].filter((n) => n >= 0 && n <= 4 && (lv.activeFloors as number[]).includes(n)).sort() as FloorId[];
}

function makeOverlay() {
  const el = document.createElement("div");
  el.style.cssText = "position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:#0008;color:#fff;font:700 28px system-ui,sans-serif;cursor:pointer;z-index:50";
  document.body.appendChild(el);
  let cb = () => {};
  el.addEventListener("click", () => cb());
  return { show(t: string) { el.textContent = t; el.style.display = "flex"; }, hide() { el.style.display = "none"; }, onClick(f: () => void) { cb = f; }, dispose() { el.remove(); } };
}
