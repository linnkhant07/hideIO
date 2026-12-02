// Minimal typings for n8ao (ships none). Verified against node_modules/n8ao/README.md and src/N8AOPostPass.js.
declare module "n8ao" {
  import type { Camera, Color, Scene } from "three";
  import { Pass } from "postprocessing";
  export interface N8AOConfiguration {
    aoRadius: number; distanceFalloff: number; intensity: number; color: Color;
    aoSamples: number; denoiseSamples: number; denoiseRadius: number; denoiseIterations: number;
    halfRes: boolean; screenSpaceRadius: boolean; gammaCorrection: boolean; accumulate: boolean;
  }
  export type N8AOQualityMode = "Performance" | "Low" | "Medium" | "High" | "Ultra";
  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    configuration: N8AOConfiguration;
    setQualityMode(mode: N8AOQualityMode): void;
    setSize(width: number, height: number): void;
  }
}
