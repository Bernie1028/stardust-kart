import type { CupId, DifficultyDef } from './types';

export const DIFFICULTIES: readonly DifficultyDef[] = [
  { id: 'easy',   name: '休閒', hint: '速度較慢，適合熟悉賽道',     speedScale: 0.86, aiSkill: 0.3,  aiDrift: 0.2,  aiPace: 0.9,   rubberBand: 0.8 },
  { id: 'normal', name: '標準', hint: '需要善用甩尾與道具',         speedScale: 1,    aiSkill: 0.62, aiDrift: 0.65, aiPace: 0.957, rubberBand: 1 },
  { id: 'hard',   name: '極速', hint: '對手走線精準，失誤代價很高', speedScale: 1.13, aiSkill: 0.95, aiDrift: 0.9,  aiPace: 0.985, rubberBand: 1.1 },
];

/** 大獎賽各名次積分。 */
export const GP_POINTS: readonly number[] = [15, 12, 10, 8, 6, 4, 2, 1];

/** 大獎賽總積分達到幾分得到第 1、2、3 顆星；約為每場第 3 名、每場第 2 名、三勝一亞。 */
export const GP_STARS: readonly number[] = [40, 48, 57];

/** 大獎賽總名次第 1、2、3 名的獎盃。 */
export const CUPS: readonly CupId[] = ['gold', 'silver', 'bronze'];
