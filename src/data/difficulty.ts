import type { DifficultyDef } from './types';

export const DIFFICULTIES: readonly DifficultyDef[] = [
  { id: 'easy',   name: '休閒', hint: '速度較慢，適合熟悉賽道',     speedScale: 0.86, aiSkill: 0.3,  aiPace: 0.915,  rubberBand: 0.8 },
  { id: 'normal', name: '標準', hint: '需要善用甩尾與道具',         speedScale: 1,    aiSkill: 0.62, aiPace: 0.96, rubberBand: 1 },
  { id: 'hard',   name: '極速', hint: '對手走線精準，失誤代價很高', speedScale: 1.13, aiSkill: 0.95, aiPace: 1.0,   rubberBand: 1.1 },
];

/** 大獎賽各名次積分。 */
export const GP_POINTS: readonly number[] = [15, 12, 10, 8, 6, 4, 2, 1];
