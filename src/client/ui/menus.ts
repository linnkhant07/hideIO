import { MODE_ORDER, MODES, type Mode } from "../../shared/game";
import { uiSound } from "../audio/uiSound";
import { el, fmtTime, wait } from "./dom";
import { getSettings, updateSettings, type Quality } from "./settings";

const CARD_COLORS = ["#FFD93D", "#FF5C9E", "#5EEBC4", "#8EC5FF", "#B9A2FF", "#FF9A3C", "#FFD93D"];
const MODE_KO: Partial<Record<Mode, string>> = { ffa: "개인전", oneSided: "일방룰", oneVsAll: "1 대 전원", teams: "팀전 · 부활", zombie: "좀비 부모", spy: "스파이", specials: "특수 이름표" };

export interface Menus {
  showMenu(): Promise<{ mode: Mode; role: "runner" | "catcher" }>;
  showResult(winText: string, stats: Record<string, number>): Promise<"again" | "menu">;
  showPause(): Promise<"resume" | "menu">;
  intro(): Promise<void>;
  openSettings(): Promise<void>;
  /** True while any menu/result/pause/settings screen is up (HUD hides, captions pause). */
  readonly overlayActive: boolean;
  onOverlayChange(fn: (active: boolean) => void): void;
}

function splitChars(text: string, parent: HTMLElement) {
  [...text].forEach((ch, i) => { const s = el("span", ch === " " ? "sp" : "", parent, ch === " " ? "" : ch); s.style.setProperty("--i", String(i)); });
}

function bgfx(parent: HTMLElement): HTMLElement {
  const b = el("div", "bgfx", parent);
  const cols = ["#FFD93D", "#FF5C9E", "#5EEBC4", "#8EC5FF", "#B9A2FF"];
  for (let i = 0; i < 16; i++) {
    const t = el("i", "", b);
    const w = 18 + ((i * 37) % 40);
    t.style.cssText = `left:${(i * 53) % 100}%;width:${w}px;height:${w * 0.62}px;background:${cols[i % 5]};--d:${12 + (i * 7) % 12}s;--dl:${-((i * 5) % 14)}s;--r:${(i % 2 ? 1 : -1) * (360 + i * 40)}deg`;
  }
  return b;
}

export function createMenus(root: HTMLElement): Menus {
  let overlays = 0;
  const listeners: ((a: boolean) => void)[] = [];
  const bump = (d: number) => { const before = overlays > 0; overlays += d; const after = overlays > 0; if (before !== after) listeners.forEach((f) => f(after)); };

  // ---- keyboard: ONE document listener dispatches to the top-most open layer only, so stacked layers
  // (pause -> settings, results over a closing pause, ...) never fight and keys never reach the game while a layer is up.
  const keyStack: ((e: KeyboardEvent) => void)[] = [];
  const onDocKey = (e: KeyboardEvent) => {
    const top = keyStack[keyStack.length - 1];
    if (!top) return;
    top(e);
    e.stopPropagation(); // the game must not latch keys (Space/E/...) pressed while a menu is up
  };
  // Space activates buttons on keyup in some browsers; we activate on keydown ourselves, so swallow the keyup to avoid a double click.
  const onDocKeyUp = (e: KeyboardEvent) => {
    if (keyStack.length && e.code === "Space" && e.target instanceof HTMLElement && e.target.closest("button,input[type=checkbox]")) e.preventDefault();
  };
  function pushKeys(fn: (e: KeyboardEvent) => void): () => void {
    if (!keyStack.length) { document.addEventListener("keydown", onDocKey, true); document.addEventListener("keyup", onDocKeyUp, true); }
    keyStack.push(fn);
    return () => {
      const i = keyStack.indexOf(fn); if (i >= 0) keyStack.splice(i, 1);
      if (!keyStack.length) { document.removeEventListener("keydown", onDocKey, true); document.removeEventListener("keyup", onDocKeyUp, true); }
    };
  }
  /** Enter/Space on a focused button or checkbox: click it explicitly (does not depend on the browser's native activation). */
  function activate(e: KeyboardEvent): boolean {
    const t = document.activeElement;
    const isBtn = t instanceof HTMLButtonElement, isCheck = t instanceof HTMLInputElement && t.type === "checkbox";
    if (!(isBtn || (isCheck && e.code === "Space"))) return false;
    if (e.code !== "Enter" && e.code !== "NumpadEnter" && e.code !== "Space") return false;
    e.preventDefault(); (t as HTMLElement).click(); return true;
  }
  /** Tab/Shift+Tab wraps inside `scope`. */
  function trapTab(e: KeyboardEvent, scope: HTMLElement) {
    const f = Array.from(scope.querySelectorAll<HTMLElement>("button,input")).filter((x) => !x.hasAttribute("disabled"));
    if (!f.length) return;
    const i = f.indexOf(document.activeElement as HTMLElement);
    e.preventDefault(); f[(i < 0 ? 0 : i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
  }

  /** At most one screen of each kind at a time: a second call returns the pending promise instead of stacking a duplicate layer. */
  const pending = new Map<string, Promise<unknown>>();
  function once<T>(key: string, make: () => Promise<T>): Promise<T> {
    const live = pending.get(key) as Promise<T> | undefined;
    if (live) return live;
    const p = make().finally(() => { if (pending.get(key) === p) pending.delete(key); });
    pending.set(key, p);
    return p;
  }

  /** Create a full-screen layer, animate it in; returns close() that animates out and removes it (idempotent). */
  function layer(cls: string, parent: HTMLElement = root) {
    const s = el("div", cls, parent);
    let closed = false;
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!closed) s.classList.add("in"); }));
    bump(1);
    return {
      s,
      close: async () => { if (closed) return; closed = true; s.classList.remove("in"); s.classList.add("out"); bump(-1); await wait(260); s.remove(); },
    };
  }

  // ---------- settings ----------
  function openSettings(): Promise<void> {
    return once("settings", () => new Promise<void>((resolve) => {
      const previous = document.activeElement as HTMLElement | null;
      const m = el("div", "modal", root); bump(1);
      requestAnimationFrame(() => requestAnimationFrame(() => { if (m.isConnected) m.classList.add("in"); }));
      const p = el("div", "panel", m);
      p.setAttribute("role", "dialog"); p.setAttribute("aria-modal", "true"); p.setAttribute("aria-label", "Settings");
      const h = el("h2", "", p, "SETTINGS "); el("small", "", h, "설정");
      const s = getSettings();

      const row = (label: string, id: string) => {
        const r = el("div", "set", p);
        const l = el("label", "", r, label); l.htmlFor = id;
        const ctl = el("div", "", r); const val = el("div", "val", r);
        return { ctl, val };
      };
      // quality segmented (radiogroup: arrows move + select)
      {
        const { ctl } = row("Graphics quality", "q-low");
        const seg = el("div", "seg", ctl); seg.setAttribute("role", "radiogroup"); seg.setAttribute("aria-label", "Graphics quality");
        (["low", "med", "high"] as Quality[]).forEach((q) => {
          const b = el("button", "", seg, q === "med" ? "Medium" : q[0].toUpperCase() + q.slice(1));
          b.id = `q-${q}`; b.dataset.q = q; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(getSettings().quality === q));
          b.onclick = () => { updateSettings({ quality: q }); uiSound("click"); seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-checked", String(x === b))); };
        });
      }
      const slider = (label: string, key: "master" | "sfx" | "music" | "sensitivity", min: number, max: number, fmt: (v: number) => string) => {
        const id = `s-${key}`, { ctl, val } = row(label, id);
        const i = el("input", "", ctl); i.type = "range"; i.id = id; i.min = String(min); i.max = String(max); i.step = "0.01"; i.value = String(s[key]);
        const sync = () => { val.textContent = fmt(+i.value); i.style.setProperty("--p", `${((+i.value - min) / (max - min)) * 100}%`); };
        i.oninput = () => { updateSettings({ [key]: +i.value }); sync(); };
        i.onchange = () => uiSound("click");
        sync();
      };
      const pct = (v: number) => `${Math.round(v * 100)}%`;
      slider("Master volume", "master", 0, 1, pct);
      slider("Sound effects", "sfx", 0, 1, pct);
      slider("Music", "music", 0, 1, pct);
      slider("Mouse sensitivity", "sensitivity", 0.3, 2.5, (v) => `${v.toFixed(2)}x`);
      const toggle = (label: string, key: "reduceShake" | "reduceFlashes" | "bigWarning") => {
        const id = `t-${key}`, { ctl } = row(label, id);
        const w = el("label", "sw", ctl);
        const i = el("input", "", w); i.type = "checkbox"; i.id = id; i.checked = s[key];
        el("span", "", w);
        i.onchange = () => { updateSettings({ [key]: i.checked }); uiSound("click"); };
      };
      toggle("Reduce camera shake", "reduceShake");
      toggle("Reduce flashes", "reduceFlashes");
      toggle("Large back-warning", "bigWarning");
      el("div", "note", p, "Reduce shake also removes hit-freeze. Reduce flashes also removes confetti and pulsing. The back-warning arrow and heartbeat are always on; large mode adds a bigger arrow with a text label.");
      const foot = el("div", "foot", p);
      const done = el("button", "btn", foot, "Done "); el("small", "", done, "Esc");

      let closing = false;
      const close = async () => {
        if (closing) return; closing = true;
        popKeys();
        m.classList.remove("in"); bump(-1); uiSound("back"); await wait(220); m.remove(); if (previous?.isConnected) previous.focus?.(); resolve();
      };
      const onKey = (e: KeyboardEvent) => {
        const t = e.target;
        if (e.code === "Escape" || (e.code === "KeyS" && !(t instanceof HTMLInputElement))) { e.preventDefault(); void close(); return; }
        if (e.code === "Tab") { trapTab(e, p); return; }
        if (t instanceof HTMLButtonElement && t.getAttribute("role") === "radio" && (e.code === "ArrowLeft" || e.code === "ArrowRight")) {
          const rs = Array.from(p.querySelectorAll<HTMLButtonElement>("[role=radio]")), i = rs.indexOf(t);
          const n = rs[Math.max(0, Math.min(rs.length - 1, i + (e.code === "ArrowRight" ? 1 : -1)))]; e.preventDefault(); n.focus(); n.click(); return;
        }
        if ((e.code === "ArrowDown" || e.code === "ArrowUp") && !(t instanceof HTMLInputElement && t.type === "range")) {
          const f = Array.from(p.querySelectorAll<HTMLElement>("button:not([role=radio]),input,[role=radio][aria-checked=true]"));
          const i = f.indexOf(t as HTMLElement);
          if (i >= 0) { e.preventDefault(); f[(i + (e.code === "ArrowDown" ? 1 : f.length - 1)) % f.length].focus(); }
          return;
        }
        activate(e);
      };
      const popKeys = pushKeys(onKey);
      done.onclick = () => void close();
      (p.querySelector("#q-" + getSettings().quality) as HTMLElement).focus();
    }));
  }

  // ---------- main menu ----------
  function showMenu(): Promise<{ mode: Mode; role: "runner" | "catcher" }> {
    return once("menu", () => new Promise<{ mode: Mode; role: "runner" | "catcher" }>((resolve) => {
      const legacy = new URLSearchParams(location.search).has("legacy");
      let role: "runner" | "catcher" = "runner";
      const { s, close } = layer("screen menu");
      s.setAttribute("role", "main");
      bgfx(s);
      const title = el("div", "title", s);
      splitChars("이름표 떼기", el("div", "ko", title));
      el("div", "en", title, "NAME TAG RIPPING");
      el("div", "sub", title, "Rip their tag. Guard your back.");
      const sb = el("button", "btn ghost settingsBtn", s, "Settings "); el("small", "", sb, "S");
      sb.onclick = () => { uiSound("click"); void openSettings(); };
      const grid = el("div", "grid", s);
      const cards: HTMLButtonElement[] = [];
      let done = false;
      const choose = async (mode: Mode) => {
        if (done) return; done = true; uiSound("confirm");
        popKeys();
        resolve({ mode, role }); await close();
      };
      const ORDER: Mode[] = legacy ? ["mall" as Mode, ...MODE_ORDER] : ["mall" as Mode];
      const mallInfo = { name: "MALL MISSION", blurb: "Closed mall, 3 catchers vs 7 runners. Runners: finish missions, collect 5 code digits, open the exit. Catchers: rip their tags.", timeLimit: 480, ref: "Running Man" };
      ORDER.forEach((m, i) => {
        const d = (m as string) === "mall" ? mallInfo : MODES[m as keyof typeof MODES];
        const c = el("button", "card", grid); c.style.setProperty("--c", CARD_COLORS[i]); c.style.setProperty("--i", String(i));
        c.dataset.mode = m;
        const r = el("div", "row", c);
        el("span", "num", r, String(i + 1).padStart(2, "0"));
        el("span", "time", r, d.timeLimit ? fmtTime(d.timeLimit) : "no limit");
        el("div", "nm", c, d.name);
        el("div", "ref", c, `${(m as string) === "mall" ? "몰 미션" : MODE_KO[m] ?? ""}${d.ref ? " · " + d.ref : ""}`);
        el("div", "bl", c, d.blurb);
        el("span", "go", c, "PLAY");
        c.onmouseenter = () => { uiSound("hover"); };
        c.onclick = () => void choose(m);
        cards.push(c);
      });
      const roleRow = el("div", "rolerow", grid);
      const rb: HTMLButtonElement[] = [];
      for (const r of ["runner", "catcher"] as const) {
        const b = el("button", "btn ghost", roleRow, r === "runner" ? "Play RUNNER" : "Play CATCHER"); rb.push(b);
        b.onclick = () => { role = r; uiSound("click"); rb.forEach((x, k) => x.classList.toggle("ghost", (k === 0) !== (role === "runner"))); };
      }
      rb[0].classList.remove("ghost");
      const tip = el("div", "tip", grid);
      el("h3", "", tip, "How to play");
      const keys: [string, string][] = [["WASD", "Move"], ["Shift", "Sprint"], ["Space", "Juke dodge / struggle"], ["E", "Hold to rip (catchers)"], ["F", "Interact: search, hold, deliver"], ["1-5", "Elevator floor / puzzle keys"], ["B", "Boost token"], ["Tab", "Mission board"], ["Q", "Look behind"]];
      for (const [k, v] of keys) { const r = el("div", "k", tip); el("kbd", "", r, k); el("span", "", r, v); }
      el("p", "", tip, "Your tag is on your BACK. Never turn it to a hunter. Grabbed? Mash Space to struggle free.");
      const hint = el("div", "hint", s);
      ([["Arrow keys", "choose"], ["Enter", "play"], ["1-7", "quick pick"], ["S", "settings"]] as const).forEach(([k, v], i) => {
        if (i) hint.appendChild(document.createTextNode("  ·  "));
        el("b", "", hint, k); hint.appendChild(document.createTextNode(` ${v}`));
      });

      const cols = () => getComputedStyle(grid).gridTemplateColumns.split(" ").length;
      const onKey = (e: KeyboardEvent) => {
        const i = cards.indexOf(document.activeElement as HTMLButtonElement);
        const go = (n: number) => { cards[Math.max(0, Math.min(cards.length - 1, n))].focus(); uiSound("hover"); };
        switch (e.code) {
          case "ArrowRight": e.preventDefault(); go(i < 0 ? 0 : i + 1); break;
          case "ArrowLeft": e.preventDefault(); go(i < 0 ? 0 : i - 1); break;
          case "ArrowDown": e.preventDefault(); go(i < 0 ? 0 : Math.min(i + cols(), cards.length - 1)); break;
          case "ArrowUp": e.preventDefault(); go(i < 0 ? 0 : i - cols()); break;
          case "KeyS": e.preventDefault(); uiSound("click"); void openSettings(); break;
          case "Tab": trapTab(e, s); break;
          case "Enter": case "NumpadEnter": case "Space":
            if (i >= 0) { e.preventDefault(); void choose(ORDER[i]); } else if (!activate(e)) { e.preventDefault(); void choose(ORDER[0]); }
            break;
          default: {
            const n = legacy ? /^(Digit|Numpad)([1-8])$/.exec(e.code) : null; if (n) { e.preventDefault(); void choose(ORDER[+n[2] - 1] ?? ORDER[0]); }
          }
        }
      };
      const popKeys = pushKeys(onKey);
      cards[0].focus({ preventScroll: true });
    }));
  }

  // ---------- results ----------
  const STAT_LABEL: Record<string, string> = { rips: "RIPS", dodges: "DODGES", surviveTime: "SURVIVED", survived: "SURVIVED", survive: "SURVIVED", time: "SURVIVED" };
  const isTimeKey = (k: string) => k === "surviveTime" || k === "survived" || k === "survive" || k === "time";
  function showResult(winText: string, stats: Record<string, number>): Promise<"again" | "menu"> {
    return once("result", () => new Promise<"again" | "menu">((resolve) => {
      const { s, close } = layer("screen result");
      bgfx(s);
      const cc = el("div", "confetti-css", s);
      const cols = ["#FFD93D", "#FF5C9E", "#5EEBC4", "#8EC5FF", "#fff"];
      for (let i = 0; i < 40; i++) { const c = el("i", "", cc); c.style.cssText = `left:${(i * 29) % 100}%;background:${cols[i % 5]};--d:${3.5 + (i % 7) * 0.6}s;--dl:${-(i % 9) * 0.55}s;--dx:${((i % 5) - 2) * 40}px;--r:${(i % 2 ? 1 : -1) * 720}deg`; }
      el("div", "banner", s, winText).setAttribute("role", "status");
      el("div", "res-sub", s, "ROUND RESULT  ·  결과");
      const grid = el("div", "stats", s);
      const keys = Object.keys(stats);
      keys.forEach((k, i) => {
        const c = el("div", "stat", grid); c.style.setProperty("--i", String(i));
        const v = el("div", "v", c, "0");
        el("div", "l", c, STAT_LABEL[k] ?? k.replace(/([A-Z])/g, " $1").toUpperCase());
        const target = stats[k], t0 = performance.now() + 450 + i * 120, dur = 700;
        const step = () => {
          const k2 = Math.min(1, Math.max(0, (performance.now() - t0) / dur)), e = 1 - (1 - k2) ** 3, cur = target * e;
          v.textContent = isTimeKey(k) ? fmtTime(cur) : String(Math.round(cur));
          if (k2 < 1 && v.isConnected) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      const btns = el("div", "res-btns", s);
      const again = el("button", "btn pink", btns, "Play again "); el("small", "", again, "Enter");
      const change = el("button", "btn mint", btns, "Change mode "); el("small", "", change, "M");
      let done = false;
      const finish = async (r: "again" | "menu") => { if (done) return; done = true; uiSound(r === "again" ? "confirm" : "click"); popKeys(); resolve(r); await close(); };
      again.onclick = () => void finish("again"); change.onclick = () => void finish("menu");
      for (const b of [again, change]) b.onmouseenter = () => uiSound("hover");
      const onKey = (e: KeyboardEvent) => {
        if (e.code === "ArrowLeft" || e.code === "ArrowRight" || e.code === "Tab") { e.preventDefault(); (document.activeElement === again ? change : again).focus(); uiSound("hover"); }
        else if (e.code === "KeyM") { e.preventDefault(); void finish("menu"); }
        else if (e.code === "Enter" || e.code === "NumpadEnter" || e.code === "Space") { e.preventDefault(); void finish(document.activeElement === change ? "menu" : "again"); }
      };
      const popKeys = pushKeys(onKey);
      again.focus({ preventScroll: true });
    }));
  }

  // ---------- pause ----------
  /** Nothing to pause while the main menu or results screen is up: resolve "resume" immediately instead of stacking a second overlay. */
  function showPause(): Promise<"resume" | "menu"> {
    if (pending.has("menu") || pending.has("result")) return Promise.resolve("resume");
    return once("pause", () => new Promise<"resume" | "menu">((resolve) => {
      const { s, close } = layer("screen menu");
      s.style.justifyContent = "center";
      const box = el("div", "pausebox", s);
      box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Paused");
      el("div", "ptitle outline", box, "PAUSED");
      const resume = el("button", "btn", box, "Resume "); el("small", "", resume, "Esc");
      const set = el("button", "btn ghost", box, "Settings "); el("small", "", set, "S");
      const quit = el("button", "btn pink", box, "Quit to menu");
      const btns = [resume, set, quit];
      let done = false;
      const finish = async (r: "resume" | "menu") => { if (done) return; done = true; uiSound(r === "resume" ? "back" : "click"); popKeys(); resolve(r); await close(); };
      resume.onclick = () => void finish("resume"); quit.onclick = () => void finish("menu"); set.onclick = () => { uiSound("click"); void openSettings(); };
      for (const b of btns) b.onmouseenter = () => uiSound("hover");
      const onKey = (e: KeyboardEvent) => {
        const i = btns.indexOf(document.activeElement as HTMLButtonElement);
        if (e.code === "Escape") { e.preventDefault(); void finish("resume"); }
        else if (e.code === "KeyS") { e.preventDefault(); uiSound("click"); void openSettings(); }
        else if (e.code === "ArrowDown" || (e.code === "Tab" && !e.shiftKey)) { e.preventDefault(); btns[(i + 1) % 3].focus(); uiSound("hover"); }
        else if (e.code === "ArrowUp" || e.code === "Tab") { e.preventDefault(); btns[(i + 2) % 3].focus(); uiSound("hover"); }
        else activate(e);
      };
      const popKeys = pushKeys(onKey);
      resume.focus({ preventScroll: true });
    }));
  }

  // ---------- 3-2-1 ----------
  /** The countdown freezes while any overlay (pause, settings) is up, and its digits are hidden behind it. */
  function intro(): Promise<void> {
    return once("intro", async () => {
      const d = el("div", "intro", root);
      d.setAttribute("aria-live", "assertive");
      const hold = async () => { while (overlays > 0 && d.isConnected) { d.classList.add("held"); await wait(100); } d.classList.remove("held"); };
      for (const n of ["3", "2", "1", "GO!"]) {
        await hold();
        d.textContent = "";
        el("div", "ring", d);
        el("div", n === "GO!" ? "num go" : "num", d, n);
        uiSound(n === "GO!" ? "go" : "tick");
        await wait(n === "GO!" ? 650 : 800);
      }
      d.remove();
    });
  }

  return { showMenu, showResult, showPause, intro, openSettings, get overlayActive() { return overlays > 0; }, onOverlayChange: (f) => { listeners.push(f); } };
}
