import type { HudView } from "../api";
import { clamp01, el, fmtTime, svgEl } from "./dom";

/**
 * HUD, HTML/CSS only, pointer-events none.
 * Bearing convention (HudView.threat.bearing / FxEvent warn.bearing): radians relative to the view,
 * 0 = straight ahead, +PI/2 = to the right, PI = directly behind. The arrow sits on a screen-edge ellipse at that angle.
 */
const WARN_L1_DIST = 6;
const WARN_L2_DIST = 3;
const warnLevelFor = (dist: number): 0 | 1 | 2 => (dist <= WARN_L2_DIST ? 2 : dist <= WARN_L1_DIST ? 1 : 0);

export interface Hud {
  root: HTMLElement;
  update(h: HudView): void;
  /** Direct warn event (fresh for ~0.35 s), used when HudView.threat lags behind. */
  warn(level: 0 | 1 | 2, dist: number, bearing: number): void;
  flash(color: string): void;
  resetState(): void;
}

const angDiff = (a: number, b: number) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

function jaggedRing(r: number, n: number): string {
  let p = "";
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    const j = Math.sin(i * 12.9898) * 43758.5453; const rr = r + ((j - Math.floor(j)) - 0.5) * (i % 2 ? 9 : 4);
    p += `${i ? "L" : "M"}${(Math.cos(a) * rr).toFixed(1)} ${(Math.sin(a) * rr).toFixed(1)} `;
  }
  return p + "Z";
}

export function createHud(parent: HTMLElement): Hud {
  const root = el("div", "hud", parent);

  // timer
  const timer = el("div", "timer", root);
  const digits = el("div", "digits", timer);
  const timerTag = el("div", "tag", timer, "LEFT");
  // alive
  const alive = el("div", "alive", root);
  const aliveChip = el("div", "chip", alive);
  const aliveN = el("span", "n", aliveChip, "0");
  el("span", "of", aliveChip, "/").classList.add("sl");
  const aliveTot = el("span", "of", aliveChip, "0");
  el("span", "of", aliveChip, "ALIVE");
  // role
  const role = el("div", "role", root);
  const roleChip = el("div", "chip", role);
  // crosshair + rip ring
  el("div", "crosshair", root).appendChild(document.createElement("i"));
  const rip = el("div", "rip", root);
  const rsvg = svgEl("svg", { viewBox: "-60 -60 120 120" }, rip);
  const ringPath = jaggedRing(46, 40);
  svgEl("path", { class: "paper", d: jaggedRing(40, 28) }, rsvg);
  svgEl("path", { class: "edge", d: ringPath, pathLength: 100 }, rsvg);
  const bar = svgEl("path", { class: "bar", d: ringPath, pathLength: 100, "stroke-dasharray": "0 100" }, rsvg);
  // stamina arc + dodge pip
  const gauge = el("div", "gauge", root);
  const gsvg = svgEl("svg", { viewBox: "0 0 300 150" }, gauge);
  const arc = "M 30 118 A 120 120 0 0 1 270 118";
  svgEl("path", { class: "track", d: arc, pathLength: 100 }, gsvg);
  const fill = svgEl("path", { class: "fill", d: arc, pathLength: 100, "stroke-dasharray": "100 100" }, gsvg);
  el("div", "lbl", gauge, "STAMINA");
  const pip = el("div", "pip ready", gauge);
  const psvg = svgEl("svg", { viewBox: "-50 -50 100 100" }, pip);
  svgEl("circle", { class: "bg", r: 40 }, psvg);
  const pring = svgEl("circle", { class: "ring", r: 34, pathLength: 100, "stroke-dasharray": "100 100" }, psvg);
  const pk = el("div", "k", pip);
  el("span", "", pk, "JUKE"); el("b", "", pk, "SPACE");
  // warning
  const warn = el("div", "warn", root);
  el("div", "glow", warn);
  const wpos = el("div", "pos", warn);
  const wrot = el("div", "rot", wpos);
  const wsvg = svgEl("svg", { viewBox: "0 0 100 100" }, wrot);
  svgEl("path", { class: "a-body", d: "M50 8 L90 86 Q93 94 85 91 L50 72 L15 91 Q7 94 10 86 Z" }, wsvg);
  svgEl("path", { class: "a-extra", d: "M50 30 L70 68 L50 58 L30 68 Z" }, wsvg);
  const wlab = el("div", "lab", wpos);
  const wchip = el("span", "chip", wlab);
  const wword = el("span", "word", wchip, "BEHIND! ");
  const wdist = el("span", "", wchip, "");
  const flashEl = el("div", "flash", root);

  // state
  let shownSec = -1, tDisp = 0, lastNow = performance.now();
  let aliveLast = -1, roleLast = "", modeLast = "", gaugeCls = "", ripOn = false, dodgeReady = true;
  let angle = Math.PI, warnOn = false, lastDirectWarn = { t: -1, level: 0 as 0 | 1 | 2, dist: 99, bearing: Math.PI };
  let vw = 1920, vh = 1080, u = 0.8;
  const measure = () => { vw = parent.clientWidth || innerWidth; vh = parent.clientHeight || innerHeight; u = parseFloat(getComputedStyle(parent).getPropertyValue("--u")) || 0.8; };
  new ResizeObserver(measure).observe(parent); measure();

  const setDigits = (s: string) => {
    if (digits.childElementCount !== s.length) { digits.textContent = ""; for (const _ of s) el("span", "", digits); }
    for (let i = 0; i < s.length; i++) { const c = digits.children[i] as HTMLElement; if (c.textContent !== s[i]) c.textContent = s[i]; c.classList.toggle("colon", s[i] === ":"); }
  };

  const hud: Hud = {
    root,
    update(h) {
      const now = performance.now(), dt = Math.min(0.1, (now - lastNow) / 1000); lastNow = now;
      // timer: tween toward the true value (smooth across hitstop / time jumps)
      const target = h.timeLimit === null ? h.time : Math.max(0, h.timeLimit - h.time);
      tDisp = Math.abs(target - tDisp) > 1.5 || shownSec < 0 ? target : tDisp + (target - tDisp) * Math.min(1, dt * 14);
      const sec = h.timeLimit === null ? Math.floor(tDisp) : Math.ceil(tDisp);
      if (sec !== shownSec) {
        const first = shownSec < 0; shownSec = sec;
        setDigits(fmtTime(sec));
        if (!first) { timer.classList.remove("bump"); void timer.offsetWidth; timer.classList.add("bump"); }
        timer.classList.toggle("low", h.timeLimit !== null && sec <= 10);
      }
      const tag = h.timeLimit === null ? "ELAPSED" : "LEFT";
      if (timerTag.textContent !== tag) timerTag.textContent = tag;
      // alive
      if (h.aliveCount !== aliveLast) {
        if (aliveLast >= 0) { alive.classList.remove("bump"); void alive.offsetWidth; alive.classList.add("bump"); }
        aliveLast = h.aliveCount; aliveN.textContent = String(h.aliveCount); aliveTot.textContent = String(h.total);
      }
      if (h.roleLine !== roleLast || h.mode !== modeLast) { roleLast = h.roleLine; modeLast = h.mode; roleChip.textContent = h.roleLine; role.classList.toggle("long", h.roleLine.length > 34); role.style.display = h.roleLine ? "" : "none"; }
      // stamina
      const st = clamp01(h.stamina);
      fill.setAttribute("stroke-dasharray", `${(st * 100).toFixed(1)} 100`);
      const cls = st < 0.04 ? "gauge empty low" : st < 0.3 ? "gauge low" : st < 0.6 ? "gauge mid" : "gauge";
      if (cls !== gaugeCls) { gaugeCls = cls; gauge.className = cls; }
      // dodge pip
      const dc = clamp01(h.dodgeCd), ready = dc >= 0.999;
      pring.setAttribute("stroke-dasharray", `${(dc * 100).toFixed(1)} 100`);
      if (ready !== dodgeReady) { dodgeReady = ready; pip.classList.toggle("ready", ready); if (ready) { pip.classList.remove("popped"); void pip.offsetWidth; pip.classList.add("popped"); } }
      // rip ring
      const rp = clamp01(h.ripProgress), on = rp > 0.01;
      bar.setAttribute("stroke-dasharray", `${(rp * 100).toFixed(1)} 100`);
      if (on !== ripOn) { ripOn = on; rip.classList.toggle("on", on); }
      rip.classList.toggle("shaky", rp > 0.5); rip.classList.toggle("hot", rp > 0.66);
      // back-warning
      let thr = h.threat && h.threat.dist <= WARN_L1_DIST ? { dist: h.threat.dist, bearing: h.threat.bearing, level: warnLevelFor(h.threat.dist) } : null;
      if (!thr && now - lastDirectWarn.t < 350 && lastDirectWarn.level > 0) thr = { dist: lastDirectWarn.dist, bearing: lastDirectWarn.bearing, level: lastDirectWarn.level };
      if (thr && thr.level > 0) {
        if (!warnOn) { angle = thr.bearing; }
        else angle += angDiff(angle, thr.bearing) * Math.min(1, dt * 16);
        const s = Math.sin(angle), c = Math.cos(angle);
        const rx = vw / 2 - 100 * u, ry = vh / 2 - 100 * u;
        wpos.style.left = `${(vw / 2 + s * rx).toFixed(1)}px`; wpos.style.top = `${(vh / 2 - c * ry).toFixed(1)}px`;
        warn.style.setProperty("--ang", `${angle}rad`);
        warn.style.setProperty("--gx", `${(50 + s * 50).toFixed(1)}%`); warn.style.setProperty("--gy", `${(50 - c * 50).toFixed(1)}%`);
        warn.style.setProperty("--lx", `${(-s * (parent.classList.contains("big") ? 135 : 78) * u).toFixed(1)}px`); warn.style.setProperty("--ly", `${(c * (parent.classList.contains("big") ? 135 : 78) * u).toFixed(1)}px`);
        wdist.textContent = `${thr.dist.toFixed(1)}m`;
        warn.classList.toggle("l2", thr.level === 2);
        if (!warnOn) { warnOn = true; warn.classList.add("on"); }
      } else if (warnOn) { warnOn = false; warn.classList.remove("on"); }
    },
    warn(level, dist, bearing) { lastDirectWarn = { t: performance.now(), level, dist, bearing }; },
    flash(color) {
      flashEl.style.setProperty("--fc", color);
      flashEl.classList.remove("on"); void flashEl.offsetWidth; flashEl.classList.add("on");
      requestAnimationFrame(() => requestAnimationFrame(() => flashEl.classList.remove("on")));
    },
    resetState() { shownSec = -1; aliveLast = -1; warnOn = false; warn.classList.remove("on"); rip.classList.remove("on"); ripOn = false; },
  };
  return hud;
}
