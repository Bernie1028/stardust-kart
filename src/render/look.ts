import { Color } from 'three';
import type { ThemeId } from '../data/types';

/** 分區調色：暗部與亮部各自偏向不同顏色，數值 1 為不變。 */
export interface Grade {
  readonly shadows: readonly [number, number, number];
  readonly highlights: readonly [number, number, number];
  readonly saturation: number;
  readonly contrast: number;
}

/** 一條賽道的光影風格。只影響畫面，與玩法和計時紀錄無關。 */
export interface Look {
  /** 車輛輪廓光。 */
  readonly rim: Color;
  /** 陰影處的補光，與主光形成冷暖對比。 */
  readonly fill: Color;
  readonly bounce: Color;
  readonly fillIntensity: number;
  /** 天空與環境反射的強度。 */
  readonly reflection: number;
  /** 反射中地面的顏色。 */
  readonly reflectedGround: Color;
  /** 反射中地平線附近的城市燈光。 */
  readonly cityGlow: number;
  readonly roadRoughness: number;
  /** 朝太陽方向的光束強度與顏色。 */
  readonly shafts: number;
  readonly shaftColor: Color;
  /** 遠景開始柔焦的距離（公尺）。 */
  readonly softFrom: number;
  readonly grade: Grade;
}

const tint = (hex: string, gain = 1): Color => new Color(hex).multiplyScalar(gain);

export const NEUTRAL_GRADE: Grade = { shadows: [1, 1, 1], highlights: [1, 1, 1], saturation: 1.08, contrast: 0.1 };

export const LOOKS: Readonly<Record<ThemeId, Look>> = {
  coral: {
    rim: tint('#fff0d2', 1.1), fill: tint('#6fb4ee'), bounce: tint('#e8c98f'), fillIntensity: 0.85,
    reflection: 0.62, reflectedGround: tint('#b9a677', 0.7), cityGlow: 0, roadRoughness: 0.62,
    shafts: 0.42, shaftColor: tint('#fff0cf'), softFrom: 190,
    grade: { shadows: [0.93, 1.0, 1.08], highlights: [1.03, 1.005, 0.96], saturation: 1.1, contrast: 0.2 },
  },
  canyon: {
    rim: tint('#ffd9a8', 1.25), fill: tint('#7d86dc'), bounce: tint('#b8623c'), fillIntensity: 1.35,
    reflection: 0.75, reflectedGround: tint('#c0764a', 0.8), cityGlow: 0, roadRoughness: 0.7,
    shafts: 0.55, shaftColor: tint('#ffc98a'), softFrom: 170,
    grade: { shadows: [0.97, 0.98, 1.12], highlights: [1.03, 1.0, 0.95], saturation: 1.08, contrast: 0.1 },
  },
  aurora: {
    rim: tint('#ffe2c4', 1.5), fill: tint('#63b6c9'), bounce: tint('#a9c2ec'), fillIntensity: 0.8,
    reflection: 0.72, reflectedGround: tint('#8fa6d6', 0.55), cityGlow: 0, roadRoughness: 0.5,
    shafts: 0.36, shaftColor: tint('#bfe6ff'), softFrom: 170,
    grade: { shadows: [0.94, 1.02, 1.08], highlights: [1.03, 1.0, 0.97], saturation: 1.1, contrast: 0.2 },
  },
  neon: {
    rim: tint('#c4f1ff', 2.1), fill: tint('#6a6fe0'), bounce: tint('#7a3f9e'), fillIntensity: 0.95,
    reflection: 1.1, reflectedGround: tint('#1a1636', 0.9), cityGlow: 0.75, roadRoughness: 0.3,
    shafts: 0.12, shaftColor: tint('#8f9cff'), softFrom: 190,
    grade: { shadows: [1.02, 1.0, 1.1], highlights: [1.0, 1.01, 1.02], saturation: 1.05, contrast: 0.08 },
  },
};
