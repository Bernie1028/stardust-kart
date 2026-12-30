import type { CupId } from './types';

/** 計時挑戰各賽道的獎牌門檻（秒）。改手感或路線後由 tests/medals.test.ts 檢查是否仍合理。 */
export const MEDAL_TIMES: Readonly<Record<string, Readonly<Record<CupId, number>>>> = {
  'coral-bay': { gold: 92, silver: 98, bronze: 105 },
  'ember-canyon': { gold: 109, silver: 118, bronze: 125 },
  'aurora-peak': { gold: 98, silver: 107, bronze: 115 },
  'neon-skyway': { gold: 105, silver: 110, bronze: 118 },
};
