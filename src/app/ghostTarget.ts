import type { CupId, TrackDef } from '../data/types';
import { createDemoGhost } from './demoGhost';
import { nextMedal, type GhostChoice } from './medals';
import type { GhostData } from './SaveData';

/** 計時挑戰要追的對象。 */
export interface GhostTarget {
  readonly data: GhostData;
  readonly pace: number;
  /** 示範車代表的獎牌；追自己的紀錄時為 null。 */
  readonly medal: CupId | null;
}

interface GhostOptions {
  readonly choice: GhostChoice;
  /** 玩家自己的幽靈車；沒有時改追示範車。 */
  readonly own: GhostData | null;
  readonly bestTime: number | undefined;
}

/** 決定要追哪一輛。示範車瞄準下一面還沒拿到的獎牌，全拿到後維持金牌；算不出來時沒有幽靈車，但仍可比賽。 */
export const ghostTarget = (track: TrackDef, { choice, own, bestTime }: GhostOptions, createDemo = createDemoGhost): GhostTarget | null => {
  if (own && choice === 'own') return { data: own, pace: 1, medal: null };
  const medal = nextMedal(track.id, bestTime) ?? 'gold';
  try {
    const { data, pace } = createDemo(track, medal);
    return { data, pace, medal };
  } catch (error) {
    console.warn('無法產生示範車，這場沒有幽靈車', error);
    return null;
  }
};
