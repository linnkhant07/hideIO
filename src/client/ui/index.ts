import type { FxEvent, HudView, Snapshot, UiApi } from "../api";
import "./styles.css";
import { createCaptions } from "./captions";
import { el } from "./dom";
import { createHud } from "./hud";
import { createMallHud } from "./mall";
import { createKillfeed } from "./killfeed";
import { createMenus } from "./menus";
import { getSettings, subscribeSettings } from "./settings";

export interface UiExtras {
  /** Feed every FxEvent here too: drives kill feed, auto captions, edge flashes and the warning arrow. */
  onEvent(e: FxEvent): void;
  /** 3-2-1-GO overlay; resolves when "GO!" has finished. */
  intro(): Promise<void>;
  /** Pause menu; resolves "resume" (Esc / button) or "menu". */
  showPause(): Promise<"resume" | "menu">;
  openSettings(): Promise<void>;
  /** Hide the in-round HUD (e.g. when leaving a round without a results screen). */
  hideHud(): void;
  setLevel(l: import("../../shared/level/types").LevelData | null): void;
  setPitch(p: number): void;
  dispose(): void;
}

export function createUi(): UiApi & UiExtras {
  const root = document.getElementById("ui-root") ?? el("div", "", document.body);
  if (!root.id) root.id = "ui-root";

  // 1 design unit = 1px at 1080p-equivalent; follows the viewport live (handles 16:9, 21:9, 1366x768).
  const fit = () => root.style.setProperty("--u", `${Math.max(0.55, Math.min(innerWidth * 9 / 16, innerHeight) / 1080).toFixed(4)}px`);
  fit(); addEventListener("resize", fit);
  // The ?debug=1 render overlay sits in the top-left corner: the HUD moves the role chip below it instead of fighting for the spot.
  try { root.classList.toggle("dbg", new URLSearchParams(location.search).has("debug")); } catch { /* no location */ }

  const unsubSettings = subscribeSettings((s) => {
    root.classList.toggle("rs", s.reduceShake);
    root.classList.toggle("rf", s.reduceFlashes);
    root.classList.toggle("big", s.bigWarning);
  });

  const hud = createHud(root);
  const captions = createCaptions(root);
  const mall = createMallHud(root);
  let pitch = 0;
  let players = new Map<string, { name: string; team: number; isMe: boolean }>();
  const info = (id: string) => players.get(id) ?? { name: id === "me" ? "YOU" : id, team: 0, isMe: id === "me" };
  const killfeed = createKillfeed(root, info);
  const menus = createMenus(root);

  let armed = false;
  const refresh = () => root.classList.toggle("hud-on", armed && !menus.overlayActive);
  menus.onOverlayChange(refresh);
  const disarm = () => { armed = false; mall.setVisible(false); mall.reset(); hud.resetState(); captions.clear(); killfeed.clear(); refresh(); };
  let myId = "me";

  const flash = (c: string) => { if (!getSettings().reduceFlashes) hud.flash(c); };

  return {
    async showMenu() { disarm(); return menus.showMenu(); },
    async showResult(winText, stats) { disarm(); return menus.showResult(winText, stats); },
    showPause: () => menus.showPause(),
    intro: () => menus.intro(),
    openSettings: () => menus.openSettings(),
    hideHud: disarm,
    setLevel: (l) => mall.setLevel(l),
    setPitch: (p) => { pitch = p; },
    dispose() { removeEventListener("resize", fit); unsubSettings(); },
    update(s: Snapshot) {
      players = new Map();
      for (const p of s.players) { players.set(p.id, { name: p.name, team: p.team, isMe: p.isMe }); if (p.isMe) myId = p.id; }
      hud.update(s.hud as HudView);
      mall.setVisible(s.hud.mode === "mall"); if (s.hud.mode === "mall") mall.update(s, pitch);
      if (!armed) { armed = true; refresh(); }
    },
    caption(text, tone) { captions.show(text, tone); },
    onEvent(e) {
      switch (e.type) {
        case "warn": hud.warn(e.level, e.dist, e.bearing); break;
        case "eliminated": killfeed.push(e.id, e.by); if (e.id === myId) { captions.show("OUT!", "betray", "탈락!"); flash("#FF3B5C"); } break;
        case "ripSuccess":
          if (e.attacker === myId) { captions.show("GOTCHA!", "hype", "찌익!"); flash("#FFD93D"); }
          else if (e.victim === myId) flash("#FF3B5C");
          break;
        case "ripWhiff": if (e.attacker === myId) captions.show("MISS!", "info", "앗!"); break;
        case "dodge": if (e.id === myId) captions.show("JUKE!", "info", "휙!"); break;
        case "roundStart": hud.resetState(); mall.reset(); break;
        case "missionOpen": captions.show("NEW MISSION!", "hype", "미션!"); break;
        case "digit": captions.show("DIGIT UNLOCKED!", "hype", "숫자!"); flash("#5EEBC4"); break;
        case "jailbreak": captions.show("JAILBREAK!", "hype", "탈옥!"); break;
        case "alarm": captions.show("ALARM!", "betray", "경보!"); break;
        default: break;
      }
    },
  };
}
