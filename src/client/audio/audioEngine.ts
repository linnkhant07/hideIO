import { subscribeSettings } from "../ui/settings";

// WebAudio graph:  sfx ─┐
//                       ├─> master ─> +8dB ─> limiter ─> ceiling(-4.5 dB) ─> destination
//                 music ┘
export interface Engine {
  ctx: BaseAudioContext;
  master: GainNode; sfx: GainNode; music: GainNode;
  white: AudioBuffer; pink: AudioBuffer;
  /** Returns the node a one-shot should connect to: a PannerNode at (x,z), or the sfx bus when `at` is absent. */
  dest(at?: { x: number; z: number }): AudioNode;
  setListener(x: number, z: number, yaw: number): void;
  /** Voice pool: false when the cap is hit so one-shots are dropped instead of piling up. */
  acquire(): boolean;
  release(): void;
  noise(pink: boolean): AudioBufferSourceNode;
  /** Stop listening to settings and drop pending panner clean-ups. */
  dispose(): void;
}

export const MAX_VOICES = 36;
export const CEILING_DB = -4.5; // limiter output ceiling; peak must stay <= -3 dBFS
const volume = (v: number) => v * v; // perceptual-ish curve

export function createEngine(ctx: BaseAudioContext, live = true): Engine {
  const master = ctx.createGain(), sfx = ctx.createGain(), music = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.12;
  const ceiling = ctx.createGain();
  ceiling.gain.value = 10 ** (CEILING_DB / 20);
  sfx.connect(master); music.connect(master); const makeup = ctx.createGain(); makeup.gain.value = 2.5; // +8 dB before the limiter
  master.connect(makeup); makeup.connect(limiter); limiter.connect(ceiling); ceiling.connect(ctx.destination);
  master.gain.value = volume(0.8); sfx.gain.value = 1; music.gain.value = volume(0.6);

  let unsub: () => void = () => {};
  if (live) {
    unsub = subscribeSettings((s) => {
      const t = ctx.currentTime;
      master.gain.setTargetAtTime(volume(s.master), t, 0.03);
      sfx.gain.setTargetAtTime(volume(s.sfx), t, 0.03);
      music.gain.setTargetAtTime(volume(s.music), t, 0.03);
    });
  }

  const mk = (pinkish: boolean) => {
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (!pinkish) { d[i] = w; continue; }
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
    }
    return buf;
  };
  const white = mk(false), pink = mk(true);
  let voices = 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  return {
    ctx, master, sfx, music, white, pink,
    dest(at) {
      if (!at) return sfx;
      const p = new PannerNode(ctx, { panningModel: "equalpower", distanceModel: "inverse", refDistance: 2.5, rolloffFactor: 1.4, maxDistance: 60, positionX: at.x, positionY: 1.2, positionZ: at.z });
      p.connect(sfx);
      const id = setTimeout(() => { timers.delete(id); try { p.disconnect(); } catch { /* already gone */ } }, 3000);
      timers.add(id);
      return p;
    },
    setListener(x, z, yaw) {
      const l = ctx.listener;
      if (l.positionX) {
        l.positionX.value = x; l.positionY.value = 1.6; l.positionZ.value = z;
        l.forwardX.value = -Math.sin(yaw); l.forwardY.value = 0; l.forwardZ.value = -Math.cos(yaw);
        l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
      }
    },
    acquire() {
      // A suspended live context never fires onended: queueing sounds into it would only pile up nodes, so drop them.
      if (voices >= MAX_VOICES || (live && ctx.state !== "running")) return false;
      voices++; return true;
    },
    release() { voices = Math.max(0, voices - 1); },
    noise(pinkish) {
      const s = ctx.createBufferSource();
      s.buffer = pinkish ? pink : white; s.loop = true;
      return s;
    },
    dispose() { unsub(); for (const id of timers) clearTimeout(id); timers.clear(); },
  };
}
