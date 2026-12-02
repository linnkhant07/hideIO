import * as THREE from "three";
import {
  BlendFunction, BloomEffect, Effect, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset,
  ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from "postprocessing";
import { N8AOPostPass } from "n8ao";
import { EXPOSURE } from "./renderer";
import type { QualitySettings } from "./quality";

/** Scales linear HDR before tone mapping (pmndrs ToneMappingEffect has no exposure control). */
class ExposureEffect extends Effect {
  constructor(exposure: number) {
    super("ExposureEffect",
      "uniform float exposure; void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) { outputColor = vec4(inputColor.rgb * exposure, inputColor.a); }",
      { blendFunction: BlendFunction.NORMAL, uniforms: new Map<string, THREE.Uniform>([["exposure", new THREE.Uniform(exposure)]]) });
  }
}

export interface PostFx {
  composer: EffectComposer;
  setSize(w: number, h: number): void;
  apply(q: QualitySettings): void;
  render(dt: number): void;
  dispose(): void;
  /** mall look: neutral contact-shadow tint, less vignette */
  setMall(on: boolean): void;
}

/** Render -> N8AO -> EffectPass(Exposure, Bloom, Vignette, ToneMapping) -> SMAA. HalfFloat, multisampling 0. */
export function createPostFx(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): PostFx {
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());

  const renderPass = new RenderPass(scene, camera);
  const ao = new N8AOPostPass(scene, camera, size.x, size.y);
  ao.configuration.aoRadius = 1.1;      // tight enough that AO hugs shelf edges instead of speckling thousands of tiny products
  ao.configuration.distanceFalloff = 1.0;
  ao.configuration.intensity = 3.2;
  ao.configuration.color = new THREE.Color(0x3a1d52); // tinted contact shadows read richer than black on pastels

  const exposure = new ExposureEffect(EXPOSURE);
  const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.9, luminanceSmoothing: 0.15, intensity: 0.5, radius: 0.7 });
  const vignette = new VignetteEffect({ offset: 0.32, darkness: 0.5 });
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  // Two variants so Low can skip the (multi-pass) bloom entirely.
  const fxBloom = new EffectPass(camera, exposure, bloom, vignette, tone);
  const fxLite = new EffectPass(camera, exposure, vignette, tone);
  const smaa = new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.HIGH }));

  composer.addPass(renderPass);
  composer.addPass(ao);
  composer.addPass(fxBloom);
  composer.addPass(fxLite);
  composer.addPass(smaa);

  return {
    composer,
    setSize(w, h) { composer.setSize(w, h, true); },
    apply(q) {
      ao.enabled = q.ao;
      if (q.ao) {
        ao.configuration.halfRes = q.aoHalfRes; ao.setQualityMode(q.aoMode);
        ao.configuration.denoiseIterations = q.aoMode === "Medium" || q.aoMode === "High" ? 3 : 2; // extra blur pass kills the grain on stock edges
      }
      fxBloom.enabled = q.bloom; fxLite.enabled = !q.bloom;
      bloom.intensity = q.bloomIntensity;
      smaa.enabled = q.smaa;
    },
    render(dt) { composer.render(dt); },
    setMall(on) {
      ao.configuration.color = new THREE.Color(on ? 0x2d2a28 : 0x3a1d52);
      ao.configuration.aoRadius = on ? 1.6 : 1.1; ao.configuration.intensity = on ? 2.4 : 3.2;
      vignette.darkness = on ? 0.3 : 0.5;
    },
    dispose() { composer.dispose(); },
  };
}
