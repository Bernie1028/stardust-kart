import type { Kart } from '../kart/Kart';

/** 已完賽者依時間，其餘依前進距離。就地排序並寫回名次。 */
export const updateStandings = (order: Kart[]): void => {
  order.sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished) return a.finishTime - b.finishTime || a.id - b.id;
    return b.progress - a.progress || a.id - b.id;
  });
  order.forEach((kart, i) => {
    kart.rank = i + 1;
  });
};

const MIN_PACE = 12;

/** 玩家衝線後，為尚未完賽的對手估算完賽時間。 */
export const estimateFinishTime = (kart: Kart, raceLength: number, time: number): number => {
  if (kart.finished) return kart.finishTime;
  const pace = Math.max(MIN_PACE, kart.progress / Math.max(time, 1));
  return time + Math.max(0, raceLength - kart.progress) / pace;
};
