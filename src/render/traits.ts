import type { ThemeId } from '../data/types';
import type { GrainKind } from './surface';

export type RoadPattern = 'asphalt' | 'brick' | 'slab' | 'plate' | 'panel';

/** 路面材質的主題差異。 */
export interface RoadStyle {
  readonly pattern: RoadPattern;
  readonly metalness: number;
  readonly bump: number;
  /** 路邊堆積的沙塵。 */
  readonly dust: number;
  /** 濕亮水痕。 */
  readonly puddles: number;
  readonly grain: GrainKind;
}

/** 主題之間的結構差異；顏色在賽道資料的 theme，光影在 look.ts。 */
export interface ThemeTraits {
  /** 懸在空中，沒有地形。 */
  readonly floating: boolean;
  /** 護欄頂端有發光線。 */
  readonly litRails: boolean;
  /** 以木柵欄取代實心護欄。 */
  readonly fence: boolean;
  /** 水面在各種表面投下流動的光紋。 */
  readonly caustics: boolean;
  /** 煙塵粒子帶有翻騰的細節與受光。 */
  readonly richSmoke: boolean;
  /** 沒有空氣：太陽周圍沒有光暈。 */
  readonly airless: boolean;
  readonly road: RoadStyle;
}

const ASPHALT: RoadStyle = { pattern: 'asphalt', metalness: 0, bump: 0.35, dust: 0.8, puddles: 0, grain: 'asphalt' };
const GROUNDED: ThemeTraits = { floating: false, litRails: false, fence: false, caustics: false, richSmoke: false, airless: false, road: ASPHALT };

export const THEME_TRAITS: Readonly<Record<ThemeId, ThemeTraits>> = {
  coral: GROUNDED,
  canyon: GROUNDED,
  aurora: { ...GROUNDED, litRails: true },
  neon: { ...GROUNDED, floating: true, litRails: true, road: { pattern: 'asphalt', metalness: 0.35, bump: 0.1, dust: 0, puddles: 0.13, grain: 'wetAsphalt' } },
  meadow: { ...GROUNDED, fence: true, richSmoke: true, road: { ...ASPHALT, pattern: 'brick', dust: 0.35 } },
  abyss: { ...GROUNDED, caustics: true, richSmoke: true, road: { ...ASPHALT, pattern: 'slab', dust: 0.95 } },
  clockwork: { ...GROUNDED, floating: true, richSmoke: true, road: { pattern: 'plate', metalness: 0.6, bump: 0.16, dust: 0, puddles: 0.06, grain: 'wetAsphalt' } },
  orbit: { ...GROUNDED, floating: true, litRails: true, richSmoke: true, road: { pattern: 'panel', metalness: 0.1, bump: 0.06, dust: 0, puddles: 0, grain: 'hull' }, airless: true },
};
