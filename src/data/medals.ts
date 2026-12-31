import { mirrorId } from './tracks/mirror';
import type { CupId } from './types';

type MedalTimes = Readonly<Record<string, Readonly<Record<CupId, number>>>>;

/** 計時挑戰各賽道的獎牌門檻（秒）。改手感或路線後由 tests/medals.test.ts 檢查是否仍合理。 */
const BASE_TIMES: MedalTimes = {
  'coral-bay': { gold: 92, silver: 98, bronze: 105 },
  'ember-canyon': { gold: 109, silver: 118, bronze: 125 },
  'aurora-peak': { gold: 98, silver: 107, bronze: 115 },
  'neon-skyway': { gold: 105, silver: 110, bronze: 118 },
  'windmill-orchard': { gold: 93, silver: 100, bronze: 108 },
  'sunken-temple': { gold: 105, silver: 113, bronze: 118 },
  'clockwork-factory': { gold: 101, silver: 109, bronze: 117 },
  'star-ring': { gold: 100, silver: 104, bronze: 110 },
};

/** 鏡像賽道的長度與彎道相同，沿用原賽道的門檻。 */
export const MEDAL_TIMES: MedalTimes = {
  ...BASE_TIMES,
  ...Object.fromEntries(Object.entries(BASE_TIMES).map(([id, times]) => [mirrorId(id), times])),
};
