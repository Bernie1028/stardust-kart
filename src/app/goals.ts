import { CUPS, DIFFICULTIES, GP_STARS } from '../data/difficulty';
import { GRAND_PRIX } from '../data/tracks';
import type { CupId, DifficultyDef } from '../data/types';
import type { GrandPrix } from '../sim/race/GrandPrix';
import { grandPrixOf, resultKey } from './gpRules';
import type { SaveState } from './SaveData';

/** 前三名的獎盃；沒有成績或名次較後則沒有。 */
export const cupFor = (rank: number | undefined): CupId | null => (rank === undefined ? null : CUPS[rank - 1] ?? null);

/** 拿到下一顆星需要的總積分；已滿星則為 null。 */
export const nextStarAt = (stars: number): number | null => GP_STARS[stars] ?? null;

export const starsFor = (points: number): number => GP_STARS.filter((needed) => points >= needed).length;

/** 任一盃賽、任一難度拿到金盃後開放鏡像賽道；由獎盃推算，不另外存檔。 */
export const isMirrorUnlocked = ({ trophies }: Pick<SaveState, 'trophies'>): boolean => Object.values(trophies).includes(1);

export interface GpOutcome {
  readonly rank: number;
  readonly points: number;
  readonly stars: number;
  /** 獎盃或星星刷新了此盃賽、此難度的最佳成績。 */
  readonly isBest: boolean;
  /** 這次奪冠首次解鎖了鏡像賽道。 */
  readonly unlocksMirror: boolean;
  /** 給玩家的下一個目標。 */
  readonly goal: string;
  /** 奪冠後可挑戰的更高難度。 */
  readonly challenge: DifficultyDef | null;
  /** 需要寫入存檔的變更。 */
  readonly patch: Pick<SaveState, 'trophies' | 'stars' | 'grandPrix'>;
}

const goalOf = (gp: GrandPrix, points: number, stars: number, challenge: DifficultyDef | null): string => {
  const rank = gp.playerRank;
  const behind = (target: number): number => Math.max(1, gp.standings[target - 1].points - points);
  if (rank > CUPS.length) return `總名次進前三名就有獎盃，還差 ${behind(CUPS.length)} 分。`;
  if (rank > 1) return `離冠軍還差 ${behind(1)} 分，再挑戰一次！`;
  if (stars < GP_STARS.length) return `再多 ${GP_STARS[stars] - points} 分就能拿到 ${stars + 1} 顆星。`;
  return challenge ? `三星冠軍！下一站：「${challenge.name}」難度。` : '最高難度三星冠軍，你就是星塵傳奇！';
};

/** 結算整個大獎賽：獎盃看總名次、星星看總積分，各自保留最佳成績。 */
export const gpOutcome = (save: SaveState, gp: GrandPrix): GpOutcome => {
  const { difficulty, playerRank: rank } = gp;
  const key = resultKey(grandPrixOf(gp).id, difficulty);
  const { points } = gp.standings[rank - 1];
  const stars = starsFor(points);
  const bestRank = save.trophies[key] ?? Infinity;
  const bestStars = save.stars[key] ?? 0;
  const challenge = rank === 1 ? DIFFICULTIES[DIFFICULTIES.findIndex((d) => d.id === difficulty) + 1] ?? null : null;
  return {
    rank, points, stars, challenge,
    isBest: (cupFor(rank) !== null && rank < bestRank) || stars > bestStars,
    unlocksMirror: rank === 1 && !isMirrorUnlocked(save),
    goal: goalOf(gp, points, stars, challenge),
    patch: {
      trophies: { ...save.trophies, [key]: Math.min(bestRank, rank) },
      stars: { ...save.stars, [key]: Math.max(bestStars, stars) },
      grandPrix: null,
    },
  };
};

/** 標題畫面顯示的目標：從目前難度開始，每個盃賽先金盃再滿星，都達成才換下一個難度。 */
export const nextGoal = ({ difficulty, trophies, stars }: Pick<SaveState, 'difficulty' | 'trophies' | 'stars'>): string => {
  const current = DIFFICULTIES.findIndex((d) => d.id === difficulty);
  for (const { id, name } of [...DIFFICULTIES.slice(current), ...DIFFICULTIES.slice(0, current)]) {
    for (const cup of GRAND_PRIX) {
      const key = resultKey(cup.id, id);
      if (trophies[key] !== 1) return `下一個目標：${cup.name}「${name}」金盃`;
      if ((stars[key] ?? 0) < GP_STARS.length) return `下一個目標：${cup.name}「${name}」三顆星`;
    }
  }
  return '所有金盃與星星全部達成！';
};
