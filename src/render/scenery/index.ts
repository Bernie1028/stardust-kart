import type { ThemeId } from '../../data/types';
import { buildAbyss } from './abyss';
import { buildAurora } from './aurora';
import { buildCanyon } from './canyon';
import { buildClockwork } from './clockwork';
import { buildCoral } from './coral';
import { buildMeadow } from './meadow';
import { buildNeon } from './neon';
import { buildOrbit } from './orbit';
import type { SceneryContext } from './scatter';

/** 場景的每幀更新（飄動、飛行等）；靜態場景回傳空函式。 */
export type SceneryUpdate = (time: number) => void;
export type SceneryBuilder = (ctx: SceneryContext) => SceneryUpdate;

/** 新增主題：實作 SceneryBuilder 並註冊，漏掉時編譯會失敗。 */
export const SCENERY: Readonly<Record<ThemeId, SceneryBuilder>> = {
  coral: buildCoral, canyon: buildCanyon, aurora: buildAurora, neon: buildNeon,
  meadow: buildMeadow, abyss: buildAbyss, clockwork: buildClockwork, orbit: buildOrbit,
};
