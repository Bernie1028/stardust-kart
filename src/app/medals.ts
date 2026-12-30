import { CUPS } from '../data/difficulty';
import { MEDAL_TIMES } from '../data/medals';
import type { CupId } from '../data/types';

export const MEDAL_NAMES: Readonly<Record<CupId, string>> = { gold: '金牌', silver: '銀牌', bronze: '銅牌' };

/** 計時挑戰要追的幽靈車：自己的最佳紀錄，或達標用的示範車。 */
export type GhostChoice = 'own' | 'demo';

/** 門檻都是整秒，不顯示小數。 */
export const formatLimit = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** 獎牌由最佳時間換算，不另外存檔。 */
export const medalFor = (trackId: string, time: number | undefined): CupId | null =>
  (time === undefined ? null : CUPS.find((medal) => time <= MEDAL_TIMES[trackId][medal]) ?? null);

/** 下一面還沒拿到的獎牌；已有金牌則為 null。 */
export const nextMedal = (trackId: string, best: number | undefined): CupId | null => {
  const earned = medalFor(trackId, best);
  return earned === null ? CUPS[CUPS.length - 1] : CUPS[CUPS.indexOf(earned) - 1] ?? null;
};

/** 結算畫面給玩家的下一個目標；previous 為這次之前的最佳時間。 */
export const timeTrialGoal = (trackId: string, time: number, previous: number | undefined): string => {
  const best = Math.min(time, previous ?? Infinity);
  const next = nextMedal(trackId, best);
  if (!next) return '已達成金牌，挑戰更快的自己吧！';
  const limit = MEDAL_TIMES[trackId][next];
  return best === time ? `再快 ${(time - limit).toFixed(3)} 秒就能拿到${MEDAL_NAMES[next]}` : `下一個目標：${MEDAL_NAMES[next]}，${formatLimit(limit)} 內完成`;
};
