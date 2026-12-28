import type { ThemeId } from '../../data/types';
import { buildAurora } from './aurora';
import { buildCanyon } from './canyon';
import { buildCoral } from './coral';
import { buildNeon } from './neon';
import type { SceneryContext } from './scatter';

/** 場景的每幀更新（飄動、飛行等）；靜態場景回傳空函式。 */
export type SceneryUpdate = (time: number) => void;
export type SceneryBuilder = (ctx: SceneryContext) => SceneryUpdate;

/** 新增主題：實作 SceneryBuilder 並註冊，漏掉時編譯會失敗。 */
export const SCENERY: Readonly<Record<ThemeId, SceneryBuilder>> = {
  coral: buildCoral, canyon: buildCanyon, aurora: buildAurora, neon: buildNeon,
};
