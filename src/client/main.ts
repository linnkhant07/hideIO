// Thin bootstrap: wire modules.ts into a session. Query params: ?debug=1 ?seed=N ?autoplay=1 (bots only, no pointer lock) ?mode=ffa|...
import type { Mode } from "../shared/types";
import { MODE_ORDER } from "../shared/config";
import type { Modules } from "./api";
import { createAudio, createCharacters, createJuice, createRender, createUi } from "./modules";
import { createSession, type Session } from "./session";

interface Hideio { readonly ready: boolean; readonly menuOpen: boolean; session: Session | null; error: string | null; render?: unknown; characters?: unknown }
declare global { interface Window { __hideio: Hideio } }

const q = new URLSearchParams(location.search);
const debug = q.has("debug");
const autoplay = q.get("autoplay") === "1";
const seedParam = Number(q.get("seed"));
const seed = q.has("seed") && Number.isFinite(seedParam) ? seedParam : (Math.random() * 2 ** 31) | 0;
const modeParam = q.get("mode") as Mode | null;
const mode = modeParam && (modeParam === "mall" || MODE_ORDER.includes(modeParam)) ? modeParam : undefined;

const canvas = document.getElementById("game") as HTMLCanvasElement; // provided by index.html
canvas.style.cssText = "display:block;position:fixed;inset:0;width:100%;height:100%";

const hideio: Hideio = {
  get ready() { return !!hideio.session?.ready; }, // arena + characters loaded, first frames presented (also while the menu is open)
  get menuOpen() { return !!hideio.session?.menuOpen; },
  session: null, error: null,
};
window.__hideio = hideio;
const onError = (e: unknown) => { hideio.error = String(e); console.error(e); };

const render = createRender();
const characters = createCharacters(render);
const modules: Modules = { render, characters, ui: createUi(), juice: createJuice(render), audio: createAudio() };
if (debug) { hideio.render = render; hideio.characters = characters; } // QA: verifyFootprints(), stats()
const session = createSession(modules, { canvas, seed, autoplay, debug, mode, onError });
hideio.session = session;

session.start().catch(onError);
