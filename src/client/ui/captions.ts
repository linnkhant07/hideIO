import { el } from "./dom";

export interface Captions {
  show(text: string, tone: string, sub?: string): void;
  clear(): void;
}

const MIN_GAP_MS = 1200; // at most one caption per 1.2 s
const LIFE_MS = 1100;

/** Show-style captions: per-letter staggered pop-in; rate-limited with a 1-deep queue (newest wins). */
export function createCaptions(parent: HTMLElement): Captions {
  const root = el("div", "captions", parent);
  let lastShown = -1e9;
  let pending: { text: string; tone: string; sub?: string } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let flip = 1;

  const render = (text: string, tone: string, sub?: string) => {
    lastShown = performance.now();
    const c = el("div", `cap ${tone === "hype" || tone === "betray" ? tone : "info"}`, root);
    if (text.length > 14) c.classList.add("small");
    c.style.setProperty("--rot", `${(2 + Math.random() * 3) * flip}deg`); flip = -flip;
    c.style.setProperty("--life", `${LIFE_MS}ms`);
    const m = el("div", "main", c);
    [...text].forEach((ch, i) => { const s = el("span", ch === " " ? "sp" : "", m, ch === " " ? "" : ch); s.style.setProperty("--i", String(i)); });
    if (sub) el("div", "sub", c, sub);
    setTimeout(() => c.remove(), LIFE_MS + 400);
  };

  const flush = () => {
    timer = null;
    if (!pending) return;
    const p = pending; pending = null;
    render(p.text, p.tone, p.sub);
  };

  return {
    show(text, tone, sub) {
      const wait = lastShown + MIN_GAP_MS - performance.now();
      if (wait <= 0 && !timer) { render(text, tone, sub); return; }
      pending = { text, tone, sub }; // replaces any older pending caption
      if (!timer) timer = setTimeout(flush, Math.max(0, wait));
    },
    clear() { pending = null; if (timer) clearTimeout(timer); timer = null; root.textContent = ""; },
  };
}
