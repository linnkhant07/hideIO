// Mall Mission HUD: mission cards, code digits, floor badge, stacked minimap, objective markers, elevator panel, PA, spectate hint.
import type { LevelData, FloorId } from "../../shared/level/types";
import type { MissionHud, Snapshot } from "../api";
import { el } from "./dom";

const FLOOR_NAME = ["B1", "L1", "L2", "L3", "L4"];
const MW = 220, MH = 147, SC = MW / 96; // minimap px, 96x64 m
const KIND_COL: Record<string, string> = { wall: "#4b5280", shopfront: "#6a73b0", glass: "#9fd8ff", balustrade: "#9fd8ff", pillar: "#4b5280", shelf: "#7d7aa8", counter: "#7d7aa8" };
const FOV_V = (75 * Math.PI) / 180;

export interface MallHud {
  update(s: Snapshot, pitch: number): void;
  setLevel(l: LevelData | null): void;
  reset(): void;
  setVisible(v: boolean): void;
}

export function createMallHud(parent: HTMLElement): MallHud {
  const root = el("div", "mall", parent);
  const top = el("div", "m-top", root);
  const badge = el("div", "m-floor", top);
  const code = el("div", "m-code", top);
  const sub = el("div", "m-sub", top);
  const pa = el("div", "m-pa", root);
  const cards = el("div", "m-cards", root);
  const board = el("div", "m-board", root);
  const mark = el("div", "m-marks", root);
  const center = el("div", "m-center", root);
  const carry = el("div", "m-carry", center);
  const ring = el("div", "m-ring", center);
  const ringBar = el("i", "", ring);
  const boost = el("div", "m-boost", root, "B  BOOST READY");
  const spec = el("div", "m-spec", root);
  const cab = el("div", "m-cab", root);
  const mini = el("div", "m-mini", root);
  const cv = el("canvas", "", mini); cv.width = MW; cv.height = MH;
  const chips = el("div", "m-chips", mini);
  const g = cv.getContext("2d")!;
  let level: LevelData | null = null;
  const layers = new Map<number, HTMLCanvasElement>();
  let paT = 0, paText = "", cardKey = "", tab = false, cabKey = "", lastNow = performance.now();

  const onKey = (e: KeyboardEvent, d: boolean) => { if (e.code === "Tab") { e.preventDefault(); tab = d; board.classList.toggle("on", d); } };
  addEventListener("keydown", (e) => onKey(e, true)); addEventListener("keyup", (e) => onKey(e, false));

  const lx = (x: number) => (x + 48) * SC, lz = (z: number) => (z + 32) * SC;
  function layer(f: number): HTMLCanvasElement | null {
    if (!level) return null;
    let c = layers.get(f); if (c) return c;
    c = document.createElement("canvas"); c.width = MW; c.height = MH;
    const x = c.getContext("2d")!;
    x.fillStyle = "rgba(20,24,60,.75)"; x.fillRect(0, 0, MW, MH);
    for (const v of level.voids) if (v.floors.includes(f as FloorId)) { x.fillStyle = "#0d1030"; x.fillRect(lx(v.rect.x - v.rect.w / 2), lz(v.rect.z - v.rect.d / 2), v.rect.w * SC, v.rect.d * SC); }
    for (const s of level.solids) if (s.floor === f) { x.fillStyle = KIND_COL[s.kind] ?? "#4b5280"; x.fillRect(lx(s.x - s.w / 2), lz(s.z - s.d / 2), Math.max(1, s.w * SC), Math.max(1, s.d * SC)); }
    x.fillStyle = "#FFD93D";
    for (const c2 of level.connectors) {
      if (c2.kind === "stairs") { for (const l of [c2.a, c2.b]) if (l.floor === f) x.fillRect(lx(l.x) - 3, lz(l.z) - 3, 6, 6); }
      else if (c2.kind === "escalator") { for (const l of [c2.from, c2.to]) if (l.floor === f) x.fillRect(lx(l.x) - 2, lz(l.z) - 2, 4, 4); }
      else if (c2.floors.includes(f as FloorId)) { x.strokeStyle = "#5EEBC4"; x.strokeRect(lx(c2.shaft.x - c2.shaft.w / 2), lz(c2.shaft.z - c2.shaft.d / 2), c2.shaft.w * SC, c2.shaft.d * SC); }
    }
    layers.set(f, c); return c;
  }

  function renderCards(ms: MissionHud[]) {
    let list = ms.filter((m) => m.pinned && m.status !== "done");
    if (!list.length) list = ms.filter((m) => m.status === "open" || m.status === "active");
    list = list.slice(0, 3);
    const key = list.map((m) => `${m.id}${m.status}${Math.round(m.progress * 50)}`).join("|") + ms.length;
    if (key === cardKey) return; cardKey = key;
    cards.textContent = "";
    for (const m of list) {
      const c = el("div", "m-card" + (m.status === "active" ? " act" : ""), cards);
      el("div", "t", c, `${m.icon} ${m.title}`);
      el("div", "b", c, m.blurb + (m.floor !== null ? `  [${FLOOR_NAME[m.floor]}]` : ""));
      const p = el("div", "p", c); el("i", "", p).style.width = `${Math.round(m.progress * 100)}%`;
    }
    board.textContent = "";
    el("h3", "", board, "MISSIONS");
    for (const m of ms) {
      const r = el("div", "r " + m.status, board);
      el("span", "", r, `${m.icon} ${m.title}`);
      el("span", "", r, m.status === "locked" ? "locked" : m.status === "done" ? "DONE" : `${Math.round(m.progress * 100)}%${m.floor !== null ? " " + FLOOR_NAME[m.floor] : ""}`);
    }
  }

  function renderMarks(s: Snapshot, pitch: number) {
    const me = s.players.find((p) => p.isMe); if (!me) return;
    const W = mark.clientWidth || innerWidth, H = mark.clientHeight || innerHeight;
    const aspect = W / H, tv = Math.tan(FOV_V / 2), th = tv * aspect;
    const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw);
    const ms = s.hud.missions.filter((m) => m.x !== null && m.floor !== null && m.status !== "done" && m.status !== "locked" && (m.pinned || s.hud.missions.every((q) => !q.pinned)));
    mark.textContent = "";
    for (const m of ms.slice(0, 3)) {
      const dx = m.x! - me.x, dz = m.z! - me.z, dist = Math.hypot(dx, dz) || 0.01;
      const f = dx * fx + dz * fz, r = dx * rx + dz * rz, dFloor = m.floor! - s.hud.floor;
      const dy = dFloor * 5 - 0.35;
      let sx = f > 0.1 ? r / f / th : Math.sign(r || 1) * 5;
      let sy = f > 0.1 ? -(dy / f - Math.tan(pitch)) / tv : -Math.sign(dy || 1) * 0.5;
      const off = dFloor !== 0 || Math.abs(sx) > 0.92 || Math.abs(sy) > 0.88 || f <= 0.1;
      if (off) { const k = Math.max(Math.abs(sx), Math.abs(sy), 1e-3); sx = (sx / k) * 0.92; sy = (sy / k) * 0.85; if (dFloor !== 0 && f > 0.1 && Math.abs(r / f / th) < 0.92) { sx = r / f / th; sy = dFloor > 0 ? -0.85 : 0.85; } }
      const d = el("div", "m-mk" + (off ? " off" : ""), mark, off ? (dFloor > 0 ? "▲" : dFloor < 0 ? "▼" : "◆") : "◆");
      d.style.left = `${((sx + 1) / 2) * 100}%`; d.style.top = `${((sy + 1) / 2) * 100}%`;
      el("small", "", d, `${m.icon} ${off && dFloor !== 0 ? FLOOR_NAME[m.floor!] + " " : ""}${Math.round(dist)}m`);
    }
  }

  function renderMini(s: Snapshot) {
    const me = s.players.find((p) => p.isMe); if (!me) return;
    const F = s.hud.floor, L = layer(F);
    g.clearRect(0, 0, MW, MH);
    if (L) g.drawImage(L, 0, 0); else { g.fillStyle = "rgba(20,24,60,.75)"; g.fillRect(0, 0, MW, MH); }
    for (const m of s.hud.missions) if (m.floor === F && m.x !== null && m.status !== "done" && m.status !== "locked") { g.fillStyle = "#FF5C9E"; g.fillRect(lx(m.x) - 4, lz(m.z!) - 4, 8, 8); }
    for (const it of s.items) if (it.floor === F) { g.fillStyle = "#" + it.colour.toString(16).padStart(6, "0"); g.beginPath(); g.arc(lx(it.x), lz(it.z), 3, 0, 7); g.fill(); }
    for (const c of s.hud.cues) if (c.floor === F) { g.strokeStyle = c.kind === "siren" ? "#FF3B5C" : "#FFD93D"; g.globalAlpha = Math.min(1, c.strength); g.beginPath(); g.arc(lx(c.x), lz(c.z), 8 + c.strength * 6, 0, 7); g.stroke(); g.globalAlpha = 1; }
    const perFloor = [0, 0, 0, 0, 0];
    for (const p of s.players) {
      if (!p.alive || p.isMe) continue;
      const mate = p.role === me.role;
      if (mate) perFloor[p.floor]++;
      if (p.floor !== F) continue;
      const near = Math.hypot(p.x - me.x, p.z - me.z) < 22;
      if (!mate && !near) continue;
      g.fillStyle = mate ? "#5EEBC4" : "#FF3B5C"; g.beginPath(); g.arc(lx(p.x), lz(p.z), 3.5, 0, 7); g.fill();
    }
    g.save(); g.translate(lx(me.x), lz(me.z)); g.rotate(-me.yaw); g.fillStyle = "#fff"; g.strokeStyle = "#1B1F4B"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(0, 2); g.lineTo(-5, 5); g.closePath(); g.fill(); g.stroke(); g.restore();
    const key = `${F}|${perFloor.join()}`;
    if (chips.dataset.k !== key) {
      chips.dataset.k = key; chips.textContent = "";
      for (let f = 4; f >= 0; f--) { if (level && !level.activeFloors.includes(f as FloorId)) continue; const c = el("div", "c" + (f === F ? " on" : ""), chips, FLOOR_NAME[f] + (perFloor[f] ? ` ·${perFloor[f]}` : "")); void c; }
    }
  }

  return {
    setLevel(l) { level = l; layers.clear(); chips.dataset.k = ""; },
    reset() { cardKey = ""; paT = 0; paText = ""; pa.classList.remove("on"); cabKey = ""; },
    setVisible(v) { root.style.display = v ? "" : "none"; },
    update(s, pitch) {
      const h = s.hud, now = performance.now(), dt = Math.min(0.1, (now - lastNow) / 1000); lastNow = now;
      const me = s.players.find((p) => p.isMe);
      badge.textContent = FLOOR_NAME[h.floor] ?? "";
      code.textContent = ""; h.digits.forEach((d) => el("span", d === null ? "" : "got", code, d === null ? "_" : String(d)));
      const sc = h.role === "runner" ? "RUNNER: find 5 digits, open the exit" : "CATCHER: rip tags, stop the code";
      const rel = h.catchersReleasedIn > 0 ? (h.role === "catcher" ? `  RELEASE IN ${Math.ceil(h.catchersReleasedIn)}s` : `  CATCHERS RELEASED IN ${Math.ceil(h.catchersReleasedIn)}s`) : "";
      sub.textContent = `${sc}  |  JAILED ${h.jailed}${rel}`;
      if (h.pa && h.pa !== paText) { paText = h.pa; paT = 5; pa.textContent = "PA: " + h.pa; pa.classList.add("on"); }
      if (paT > 0) { paT -= dt; if (paT <= 0) pa.classList.remove("on"); }
      renderCards(h.missions);
      carry.textContent = h.carryLine;
      ring.classList.toggle("on", h.interactProgress > 0.01); ringBar.style.width = `${Math.round(h.interactProgress * 100)}%`;
      boost.classList.toggle("on", h.boost);
      const out = !!me && !me.alive;
      spec.classList.toggle("on", out);
      if (out) { const t = s.players.find((p) => p.id === s.spectating); spec.textContent = `JAILED, watching ${t?.name ?? "..."}  |  Q/E or Space: next  |  a teammate must BREAK US OUT (Jailbreak mission)`; }
      const ck = h.cab ? `${h.cab.id}${h.cab.floor}${h.cab.doors}${h.cab.occupants}${level?.activeFloors.join("")}` : "";
      if (ck !== cabKey) {
        cabKey = ck; cab.textContent = "";
        cab.classList.toggle("on", !!h.cab);
        if (h.cab) {
          el("div", "t", cab, `ELEVATOR  ${FLOOR_NAME[Math.round(h.cab.floor)] ?? ""}  (${h.cab.doors})`);
          const row = el("div", "row", cab);
          for (let f = 0; f <= 4; f++) { if (level && !level.activeFloors.includes(f as FloorId)) continue; const b = el("div", "b" + (f === Math.round(h.cab.floor) ? " on" : ""), row, String(f + 1)); el("small", "", b, FLOOR_NAME[f]); }
        }
      }
      renderMarks(s, pitch);
      renderMini(s);
    },
  };
}
