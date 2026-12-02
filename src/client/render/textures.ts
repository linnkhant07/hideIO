import * as THREE from "three";

// All arena textures are generated procedurally on canvases (no external image assets, so nothing to license or download).

let maxAniso = 8;
export function setMaxAnisotropy(n: number) { maxAniso = Math.min(8, n); }

type Ctx = CanvasRenderingContext2D;
function mk(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  return [c, c.getContext("2d")!];
}
function toTex(c: HTMLCanvasElement, o: { srgb?: boolean; repeat?: boolean; aniso?: boolean } = {}): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = o.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = o.aniso === false ? 1 : maxAniso;
  t.generateMipmaps = true;
  return t;
}
function rnd(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function rr(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/**
 * Wait for the shared UI fonts so Hangul/Latin neon text uses them when the page defines them.
 * Generous cap (3 s): the sign atlas is baked once per arena, so a fallback font would stay for the whole session.
 */
export async function warmFonts() {
  if (!document.fonts) return;
  const load = Promise.allSettled(['900 80px "Black Han Sans"', '80px "Jua"'].map((f) => document.fonts.load(f, "마트AB")));
  await Promise.race([load, new Promise((r) => setTimeout(r, 3000))]);
}
const FONT = '"Black Han Sans","Jua","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic","Nanum Gothic",sans-serif';

/** 2x2 tile grid = 2 m x 2 m. Returns colour (near-white, tinted by material.color), roughness and bump maps. */
export function floorTextures() {
  const S = 512, T = S / 2;
  const [c, g] = mk(S, S), [rc, rg] = mk(S, S), [bc, bg] = mk(S, S);
  const r = rnd(7);
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const x = i * T, y = j * T, alt = (i + j) % 2 === 0;
    const base = alt ? 255 : 228;
    const grd = g.createLinearGradient(x, y, x + T, y + T);
    grd.addColorStop(0, `rgb(${base},${base},${base})`); grd.addColorStop(1, `rgb(${base - 14},${base - 14},${base - 10})`);
    g.fillStyle = grd; g.fillRect(x, y, T, T);
    for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(${r() < 0.5 ? 255 : 120},${r() < 0.5 ? 255 : 120},255,${0.03 + r() * 0.05})`; g.fillRect(x + r() * T, y + r() * T, 2, 2); }
    g.strokeStyle = "rgba(255,255,255,0.65)"; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, T - 10, T - 10);
    rg.fillStyle = alt ? "rgb(70,70,70)" : "rgb(95,95,95)"; rg.fillRect(x, y, T, T);
    bg.fillStyle = "#fff"; bg.fillRect(x, y, T, T);
  }
  g.strokeStyle = "#a89cb8"; g.lineWidth = 7; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(i * T, 0); g.lineTo(i * T, S); g.moveTo(0, i * T); g.lineTo(S, i * T); g.stroke(); }
  rg.strokeStyle = "#e6e6e6"; rg.lineWidth = 8; bg.strokeStyle = "#000"; bg.lineWidth = 8;
  for (let i = 0; i < 3; i++) for (const x of [rg, bg]) { x.beginPath(); x.moveTo(i * T, 0); x.lineTo(i * T, S); x.moveTo(0, i * T); x.lineTo(S, i * T); x.stroke(); }
  return {
    map: toTex(c, { repeat: true }),
    roughnessMap: toTex(rc, { srgb: false, repeat: true }),
    bumpMap: toTex(bc, { srgb: false, repeat: true }),
  };
}

/** One wall tile = 4 m x 3 m: wainscot with raised panels, chair rail, baseboard, soft striped upper wall. */
export function wallTexture(upper: string, lower: string, rail = "#ffffff", motif = "rgba(255,255,255,0.18)") {
  const W = 1024, H = 768, m = 256;
  const [c, g] = mk(W, H);
  g.fillStyle = upper; g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 128) { g.fillStyle = motif; g.fillRect(x, 0, 64, H - m); }
  // small dot motif row
  g.fillStyle = "rgba(255,255,255,0.35)";
  for (let x = 32; x < W; x += 64) for (let y = 70; y < H - m - 40; y += 90) { g.beginPath(); g.arc(x + ((y / 90) % 2) * 32, y, 4, 0, 6.3); g.fill(); }
  g.fillStyle = lower; g.fillRect(0, H - m, W, m);
  for (let i = 0; i < 4; i++) {
    const x = i * 256 + 28, y = H - m + 46, w = 200, h = 150;
    g.fillStyle = "rgba(0,0,0,0.12)"; rr(g, x + 3, y + 5, w, h, 12); g.fill();
    g.fillStyle = "rgba(255,255,255,0.22)"; rr(g, x, y, w, h, 12); g.fill();
    g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 3; rr(g, x + 10, y + 10, w - 20, h - 20, 8); g.stroke();
  }
  g.fillStyle = rail; g.fillRect(0, H - m - 12, W, 24);
  g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(0, H - m + 12, W, 8);
  g.fillStyle = "rgba(0,0,0,0.28)"; g.fillRect(0, H - 30, W, 30);
  return toTex(c, { repeat: true });
}

export function hazardJailTexture(outside: boolean) {
  const W = 1024, H = 768, m = 256;
  const [c, g] = mk(W, H);
  if (outside) {
    g.fillStyle = "#ff7a3d"; g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 64) { g.fillStyle = "rgba(255,255,255,0.8)"; g.fillRect(x + 20, 0, 22, H - m - 30); g.fillStyle = "rgba(120,30,10,0.35)"; g.fillRect(x + 42, 0, 6, H - m - 30); }
    g.fillStyle = "#ffd400"; g.fillRect(0, H - m - 30, W, 90);
    g.fillStyle = "#1a1228"; for (let x = -100; x < W + 100; x += 80) { g.beginPath(); g.moveTo(x, H - m + 60); g.lineTo(x + 40, H - m + 60); g.lineTo(x + 80, H - m - 30); g.lineTo(x + 40, H - m - 30); g.fill(); }
    g.fillStyle = "#c2411a"; g.fillRect(0, H - m + 60, W, m - 60);
  } else {
    g.fillStyle = "#2b2f66"; g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 85) { g.fillStyle = "#1b1d45"; g.fillRect(x, 0, 12, H); g.fillStyle = "rgba(140,160,255,0.35)"; g.fillRect(x + 12, 0, 4, H); }
    g.fillStyle = "#ff6a3d"; g.fillRect(0, H - m + 20, W, 14); g.fillStyle = "#1a1636"; g.fillRect(0, H - 30, W, 30);
    g.strokeStyle = "rgba(255,255,255,0.8)"; g.lineWidth = 6; g.lineCap = "round";
    for (let k = 0; k < 4; k++) { const x = 90 + k * 22; g.beginPath(); g.moveTo(x, 300); g.lineTo(x, 360); g.stroke(); }
    g.beginPath(); g.moveTo(78, 345); g.lineTo(168, 315); g.stroke();
  }
  return toTex(c, { repeat: true });
}

export function jailFloorTexture() {
  const S = 512, [c, g] = mk(S, S);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.fillStyle = (i + j) % 2 ? "#ff9a4d" : "#2d2250"; g.fillRect(i * 128, j * 128, 128, 128); g.strokeStyle = "rgba(255,255,255,0.25)"; g.lineWidth = 3; g.strokeRect(i * 128 + 3, j * 128 + 3, 122, 122); }
  return toTex(c, { repeat: true });
}

export function ceilingTexture() {
  const S = 512, [c, g] = mk(S, S);
  g.fillStyle = "#fff0f8"; g.fillRect(0, 0, S, S);
  const r = rnd(3);
  for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(150,140,175,${r() * 0.18})`; g.fillRect(r() * S, r() * S, 2, 2); }
  g.strokeStyle = "#ecdcf0"; g.lineWidth = 4;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, S); g.moveTo(0, i * 128); g.lineTo(S, i * 128); g.stroke(); }
  return toTex(c, { repeat: true });
}

export function awningTexture() {
  const [c, g] = mk(128, 32);
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 64, 32); g.fillStyle = "#b9b0c8"; g.fillRect(64, 0, 64, 32);
  return toTex(c, { repeat: true });
}

export function glowPoolTexture() {
  const [c, g] = mk(128, 128);
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  gr.addColorStop(0, "rgb(255,255,255)"); gr.addColorStop(0.5, "rgb(90,90,90)"); gr.addColorStop(1, "rgb(0,0,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return toTex(c, { aniso: false });
}

export function medallionTexture() {
  const S = 1024, [c, g] = mk(S, S), cx = S / 2;
  g.translate(cx, cx);
  const ring = (r: number, w: number, col: string) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, 6.29); g.stroke(); };
  g.fillStyle = "#ffffff"; g.beginPath(); g.arc(0, 0, 500, 0, 6.29); g.fill();
  ring(480, 24, "#ff7eb6"); ring(430, 10, "#ffd24d"); ring(330, 18, "#6fe7e0");
  g.fillStyle = "#fff4d6"; g.beginPath(); g.arc(0, 0, 320, 0, 6.29); g.fill();
  g.fillStyle = "#ffd24d"; g.beginPath();
  for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8, rad = i % 2 ? 150 : 300; g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); }
  g.closePath(); g.fill();
  g.fillStyle = "#ff5fa2"; g.beginPath(); g.arc(0, 0, 150, 0, 6.29); g.fill();
  g.fillStyle = "#fff"; g.font = `bold 78px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("이름표", 0, -34); g.font = `bold 44px ${FONT}`; g.fillText("NAME TAG", 0, 40);
  return toTex(c);
}

export interface Cell { u0: number; v0: number; u1: number; v1: number }
interface SignDef { text: string; color: string }
export const SIGNS: SignDef[] = [
  { text: "마트 MART", color: "#ff4fa8" }, { text: "패션 FASHION", color: "#4fe0ff" }, { text: "카페 CAFE", color: "#ffb12e" }, { text: "뷰티 BEAUTY", color: "#e552ff" },
  { text: "장난감 TOYS", color: "#a6ff3d" }, { text: "계산대 CHECKOUT", color: "#7ffcff" }, { text: "감옥 JAIL", color: "#ff3b30" }, { text: "과자 SNACKS", color: "#ffe400" },
  { text: "음료 DRINKS", color: "#3d8bff" }, { text: "신선 FRESH", color: "#3dff8a" }, { text: "세일 SALE", color: "#ff2e7e" }, { text: "이름표 떼기", color: "#ff8a2e" },
  { text: "전자 TECH", color: "#9b6bff" }, { text: "문구 STATIONERY", color: "#ff9f6b" }, { text: "스포츠 SPORTS", color: "#2effd0" }, { text: "HIDE·IO", color: "#ffffff" },
];

/** 2048x2048 atlas: 2 columns x 8 rows of 1024x256 neon sign cells (dark plate, glowing tube outline, Hangul + Latin). */
export function signAtlas() {
  const W = 2048, H = 2048, cw = 1024, ch = 256;
  const [c, g] = mk(W, H);
  const cells: Cell[] = [];
  SIGNS.forEach((s, i) => {
    const col = i % 2, row = Math.floor(i / 2), x = col * cw, y = row * ch;
    g.save(); g.translate(x, y);
    g.fillStyle = "#140a2c"; g.fillRect(0, 0, cw, ch);
    const gr = g.createLinearGradient(0, 0, 0, ch); gr.addColorStop(0, "rgba(255,255,255,0.07)"); gr.addColorStop(1, "rgba(0,0,0,0.25)"); g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
    g.shadowColor = s.color; g.shadowBlur = 26; g.strokeStyle = s.color; g.lineWidth = 11; rr(g, 22, 22, cw - 44, ch - 44, 46); g.stroke();
    g.shadowBlur = 0; g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 4; rr(g, 22, 22, cw - 44, ch - 44, 46); g.stroke();
    let size = 130; g.textAlign = "center"; g.textBaseline = "middle";
    do { g.font = `${size}px ${FONT}`; size -= 4; } while (g.measureText(s.text).width > cw - 140 && size > 40);
    g.shadowColor = s.color; g.shadowBlur = 34; g.fillStyle = s.color; g.fillText(s.text, cw / 2, ch / 2 + 6); g.fillText(s.text, cw / 2, ch / 2 + 6);
    g.shadowBlur = 8; g.fillStyle = "#fff"; g.globalAlpha = 0.92; g.fillText(s.text, cw / 2, ch / 2 + 6);
    g.restore();
    cells.push({ u0: x / W, u1: (x + cw) / W, v1: 1 - y / H, v0: 1 - (y + ch) / H });
  });
  return { texture: toTex(c), cells };
}

/** 2048x1024 atlas of 4 shop-window scenes (fashion, cafe, toys, beauty), 1024x512 each. */
export function windowAtlas() {
  const W = 2048, H = 1024, cw = 1024, ch = 512;
  const [c, g] = mk(W, H);
  const cells: Cell[] = [];
  const r = rnd(11);
  const scenes: ((x: number) => void)[] = [
    (x) => { // fashion
      const gr = g.createLinearGradient(0, 0, cw, ch); gr.addColorStop(0, "#ffd0e6"); gr.addColorStop(1, "#d9c8ff"); g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
      const cols = ["#ff5fa2", "#4fd6ff", "#ffd24d", "#7be0a8"];
      for (let i = 0; i < 4; i++) { const px = 140 + i * 235; g.fillStyle = "#f6e6d8"; g.beginPath(); g.arc(px, 150, 34, 0, 6.3); g.fill(); g.fillStyle = cols[i]; g.beginPath(); g.moveTo(px - 24, 190); g.lineTo(px + 24, 190); g.lineTo(px + 62, 420); g.lineTo(px - 62, 420); g.fill(); g.fillStyle = "#fff"; g.fillRect(px - 5, 420, 10, 50); }
      g.fillStyle = "#ff2e7e"; g.font = `64px ${FONT}`; g.textAlign = "center"; g.fillText("NEW 신상", 512, 80);
    },
    (x) => { // cafe
      const gr = g.createLinearGradient(0, 0, 0, ch); gr.addColorStop(0, "#fff0cf"); gr.addColorStop(1, "#ffb98a"); g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
      for (let i = 0; i < 22; i++) { g.fillStyle = ["#ff5fa2", "#ffd24d", "#4fd6ff"][i % 3]; g.beginPath(); g.arc(30 + i * 45, 40 + Math.sin(i) * 14, 9, 0, 6.3); g.fill(); }
      for (let i = 0; i < 3; i++) { const px = 200 + i * 300; g.fillStyle = "#fff"; rr(g, px - 70, 260, 140, 120, 20); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 16; g.beginPath(); g.arc(px + 78, 318, 34, -1.4, 1.4); g.stroke(); g.fillStyle = "#8a4b2e"; g.fillRect(px - 58, 272, 116, 18); g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 8; g.beginPath(); g.moveTo(px - 20, 240); g.bezierCurveTo(px - 50, 200, px + 10, 190, px - 14, 150); g.stroke(); }
      g.fillStyle = "#c2411a"; g.font = `64px ${FONT}`; g.textAlign = "center"; g.fillText("COFFEE 커피", 512, 470);
    },
    (x) => { // toys
      const gr = g.createLinearGradient(0, 0, 0, ch); gr.addColorStop(0, "#b8e8ff"); gr.addColorStop(1, "#e4f7c5"); g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
      const cols = ["#ff5f6e", "#ffd24d", "#4fb6ff", "#7be07b", "#c58bff"];
      for (let i = 0; i < 5; i++) for (let j = 0; j <= 4 - i; j++) { g.fillStyle = cols[(i + j) % 5]; g.fillRect(70 + i * 56 + j * 112, 410 - i * 100 - 4, 108, 96); g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 5; g.strokeRect(74 + i * 56 + j * 112, 414 - i * 100, 100, 88); }
      for (let i = 0; i < 4; i++) { g.fillStyle = cols[(i + 2) % 5]; g.beginPath(); g.arc(700 + i * 80, 400 - (i % 2) * 20, 42, 0, 6.3); g.fill(); g.fillStyle = "rgba(255,255,255,.5)"; g.beginPath(); g.arc(688 + i * 80, 384, 12, 0, 6.3); g.fill(); }
      g.fillStyle = "#c58bff"; g.beginPath(); g.arc(850, 190, 60, 0, 6.3); g.arc(800, 140, 24, 0, 6.3); g.arc(900, 140, 24, 0, 6.3); g.fill();
    },
    (x) => { // beauty
      const gr = g.createLinearGradient(0, 0, cw, 0); gr.addColorStop(0, "#c8f5e4"); gr.addColorStop(1, "#ffd0e6"); g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
      const cols = ["#ff5fa2", "#b07bff", "#4fd6ff", "#ffd24d", "#ff8a5f"];
      for (let i = 0; i < 6; i++) { const px = 100 + i * 160, h = 120 + (i % 3) * 50; g.fillStyle = cols[i % 5]; rr(g, px - 40, 420 - h, 80, h, 18); g.fill(); g.fillStyle = "#fff"; g.fillRect(px - 18, 420 - h - 40, 36, 44); g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(px - 28, 420 - h + 12, 12, h - 30); }
      g.fillStyle = "#fff"; for (let i = 0; i < 14; i++) { const sx = r() * cw, sy = r() * 200 + 20, s = 8 + r() * 14; g.beginPath(); g.moveTo(sx, sy - s); g.lineTo(sx + s / 3, sy - s / 3); g.lineTo(sx + s, sy); g.lineTo(sx + s / 3, sy + s / 3); g.lineTo(sx, sy + s); g.lineTo(sx - s / 3, sy + s / 3); g.lineTo(sx - s, sy); g.lineTo(sx - s / 3, sy - s / 3); g.fill(); }
    },
  ];
  scenes.forEach((paint, i) => {
    const col = i % 2, row = Math.floor(i / 2), x = col * cw, y = row * ch;
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, cw, ch); g.clip(); paint(x);
    g.fillStyle = "rgba(255,255,255,0.10)"; g.beginPath(); g.moveTo(180, 0); g.lineTo(380, 0); g.lineTo(130, ch); g.lineTo(-70, ch); g.fill();
    g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(0, ch - 40, cw, 40);
    g.restore();
    cells.push({ u0: x / W, u1: (x + cw) / W, v1: 1 - y / H, v0: 1 - (y + ch) / H });
  });
  return { texture: toTex(c), cells };
}
