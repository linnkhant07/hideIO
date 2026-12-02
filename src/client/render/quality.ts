export type Quality = "low" | "med" | "high";

export interface QualitySettings {
  pixelRatioCap: number;
  shadowMapSize: number;
  ao: boolean;
  aoHalfRes: boolean;
  aoMode: "Performance" | "Low" | "Medium" | "High";
  bloom: boolean;
  bloomIntensity: number;
  smaa: boolean;
  dynamicLights: number; // how many of the coloured point lights stay on
}

export const QUALITY_PRESETS: Record<Quality, QualitySettings> = {
  low: { pixelRatioCap: 1, shadowMapSize: 1024, ao: false, aoHalfRes: true, aoMode: "Performance", bloom: false, bloomIntensity: 0, smaa: false, dynamicLights: 1 },
  med: { pixelRatioCap: 1.25, shadowMapSize: 1024, ao: true, aoHalfRes: true, aoMode: "Low", bloom: true, bloomIntensity: 0.4, smaa: true, dynamicLights: 3 },
  high: { pixelRatioCap: 1.5, shadowMapSize: 2048, ao: true, aoHalfRes: false, aoMode: "Medium", bloom: true, bloomIntensity: 0.5, smaa: true, dynamicLights: 3 },
};
