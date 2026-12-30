import { lerp, smoothstep } from '../../core/math';
import { fbm, valueNoise } from '../../core/noise';
import type { ThemeId } from '../../data/types';

export interface TerrainProfile {
  /** 不受賽道影響時的自然地形高度。edge 為到賽道邊緣的距離。 */
  height(x: number, z: number, edge: number, roadHeight: number): number;
  /** 地形由路肩過渡到自然高度的距離。 */
  readonly blend: number;
  /** 0 為主要地面色、1 為次要地面色；cliff 為懸崖比例。 */
  tint(x: number, z: number, height: number, slope: number, edge: number): { alt: number; cliff: number };
}

const coral: TerrainProfile = {
  blend: 26,
  height: (x, z, edge, road) => {
    const hills = fbm(x * 0.012, z * 0.012) * 17 + road * 0.55 - 5;
    const shore = smoothstep(34, 105, edge + (valueNoise(x * 0.02, z * 0.02) - 0.5) * 38);
    return lerp(Math.max(hills, 2.2), -9, shore);
  },
  tint: (x, z, h, slope, edge) => ({
    alt: smoothstep(2.6, 4.6, h + (fbm(x * 0.05, z * 0.05) - 0.5) * 4) * smoothstep(1, 6, edge),
    cliff: smoothstep(0.75, 1.15, slope),
  }),
};

const canyon: TerrainProfile = {
  blend: 24,
  height: (x, z, edge, road) => {
    const base = fbm(x * 0.008 + 4, z * 0.008);
    const mesa = smoothstep(0.42, 0.5, base) * 24 + smoothstep(0.55, 0.61, base) * 30 + smoothstep(0.66, 0.7, base) * 30;
    const distance = smoothstep(12, 90, edge);
    return road * 0.8 - 1 + fbm(x * 0.04, z * 0.04) * 4 + mesa * distance;
  },
  tint: (x, z, h, slope) => ({
    alt: 0.5 + 0.5 * Math.sin(h * 0.75 + fbm(x * 0.03, z * 0.03) * 5),
    cliff: smoothstep(0.4, 0.9, slope),
  }),
};

const aurora: TerrainProfile = {
  blend: 30,
  height: (x, z, edge, road) => {
    const ridge = 1 - Math.abs(fbm(x * 0.006 + 9, z * 0.006) * 2 - 1);
    const peaks = Math.pow(ridge, 3) * 130 * smoothstep(30, 210, edge);
    return road * 0.9 + (fbm(x * 0.02, z * 0.02) - 0.4) * 14 + peaks;
  },
  tint: (x, z, _h, slope) => ({
    alt: fbm(x * 0.02, z * 0.02),
    // 中等坡度仍會積雪，只有陡面露出岩石；雜訊讓雪線不規則
    cliff: smoothstep(1.2, 2.3, slope + (fbm(x * 0.05, z * 0.05) - 0.5) * 1.2) * 0.85,
  }),
};

const neon: TerrainProfile = {
  blend: 1,
  height: () => -10,
  tint: () => ({ alt: 0, cliff: 0 }),
};

export const TERRAIN_PROFILES: Readonly<Record<ThemeId, TerrainProfile>> = { coral, canyon, aurora, neon };
