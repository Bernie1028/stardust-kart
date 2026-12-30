import { DIFFICULTIES } from '../data/difficulty';
import type { DifficultyDef, DifficultyId } from '../data/types';
import type { RaceStats } from './Coach';

const PODIUM = 3;
/** 這個名次以後才建議降低難度，差一點上頒獎台的玩家不需要。 */
const STRUGGLING_RANK = 6;
const FEW_DRIFTS = 4;
const FEW_ITEMS = 3;

/** 依玩家這場的操作給一項最有幫助的建議；前三名不需要。 */
export const adviceFor = (rank: number, { driftBoosts, itemsUsed }: RaceStats): string | null => {
  if (rank <= PODIUM) return null;
  if (driftBoosts < FEW_DRIFTS) return `這場甩尾加速 ${driftBoosts} 次。過彎時按住甩尾，火花變色後放開，每個彎都能多衝一段。`;
  if (itemsUsed < FEW_ITEMS) return `這場用了 ${itemsUsed} 次道具。經過道具箱就撿，拿到後早點用掉，才有空位撿下一個。`;
  return '甩尾和道具都用上了！接著試試按住甩尾久一點，火花變成橘色、紫色會衝得更遠。';
};

/** 名次落後時可以改玩的較低難度；已是最低則為 null。 */
export const easierDifficulty = (rank: number, current: DifficultyId): DifficultyDef | null => {
  if (rank < STRUGGLING_RANK) return null;
  return DIFFICULTIES[DIFFICULTIES.findIndex((d) => d.id === current) - 1] ?? null;
};
