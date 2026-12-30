import { Color, type ColorRepresentation } from 'three';

/** 人眼對紅、綠、藍的亮度權重（Rec. 709）；泛光也以此判斷門檻。 */
const LUMINANCE = [0.2126, 0.7152, 0.0722] as const;
/** 泛光從 1.0 開始出現，各種霓虹燈以此為基準。 */
export const NEON = { barrier: 1.1, ring: 1.3, warning: 1.35 } as const;

export const luminance = ({ r, g, b }: Color): number => r * LUMINANCE[0] + g * LUMINANCE[1] + b * LUMINANCE[2];

/**
 * 把顏色提高到指定亮度。同樣的倍率下，粉紅與紫色遠比青色暗而不會泛光，
 * 因此發光物以亮度而非倍率設定，各種色相才會一樣亮。
 */
export const glowing = (color: ColorRepresentation, target: number): Color => {
  const base = new Color(color);
  return base.multiplyScalar(target / Math.max(luminance(base), 0.01));
};
