import { el, svgEl } from "./dom";

export interface Killfeed {
  push(victimId: string, byId: string | null): void;
  clear(): void;
}
export interface NameInfo { name: string; team: number; isMe: boolean }

const TEAM_COLORS = ["#8EC5FF", "#FF5C9E", "#5EEBC4", "#FFD93D", "#B9A2FF", "#FF9A3C"];
const LIFE_MS = 5200, MAX = 5;

/** Team marker uses a SHAPE as well as a colour (circle / square / triangle / diamond) so it is colour-blind safe. */
function shape(team: number, color: string): SVGElement {
  const s = svgEl("svg", { viewBox: "0 0 14 14" });
  const k = ((team % 4) + 4) % 4;
  const d = ["M7 1 A6 6 0 1 1 6.99 1Z", "M2 2H12V12H2Z", "M7 1L13 12H1Z", "M7 0.5L13.5 7L7 13.5L0.5 7Z"][k];
  svgEl("path", { d, fill: color, stroke: "#1B1F4B", "stroke-width": 1.5, "stroke-linejoin": "round" }, s);
  return s;
}

export function createKillfeed(parent: HTMLElement, info: (id: string) => NameInfo): Killfeed {
  const root = el("div", "killfeed", parent);
  const chip = (id: string) => {
    const i = info(id);
    const c = el("span", "name" + (i.isMe ? " me" : ""));
    const col = TEAM_COLORS[((i.team % TEAM_COLORS.length) + TEAM_COLORS.length) % TEAM_COLORS.length];
    c.style.setProperty("--c", col);
    c.appendChild(shape(i.team, col));
    c.appendChild(document.createTextNode(i.name));
    return c;
  };
  return {
    push(victimId, byId) {
      const row = el("div", "kill");
      if (byId) {
        row.appendChild(chip(byId));
        el("span", "arrow", row);
        row.appendChild(chip(victimId));
      } else {
        row.appendChild(chip(victimId));
        el("span", "tagicon", row);
        el("span", "name", row, "is OUT");
      }
      if (info(victimId).isMe || (byId && info(byId).isMe)) row.classList.add("me-kill");
      root.appendChild(row);
      while (root.childElementCount > MAX) root.firstElementChild?.remove();
      setTimeout(() => { row.classList.add("out"); setTimeout(() => row.remove(), 420); }, LIFE_MS);
    },
    clear() { root.textContent = ""; },
  };
}
