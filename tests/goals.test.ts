import { describe, expect, test } from 'vitest';
import { cupFor, gpOutcome, nextGoal, nextStarAt, starsFor } from '../src/app/goals';
import { grandPrixOf, RESULT_KEYS, restoreGrandPrix, rulesOf } from '../src/app/gpRules';
import { parseSave } from '../src/app/SaveData';
import { CHARACTERS } from '../src/data/characters';
import { GP_POINTS, GP_STARS } from '../src/data/difficulty';
import { GRAND_PRIX, TRACKS } from '../src/data/tracks';
import type { DifficultyId } from '../src/data/types';
import { GrandPrix } from '../src/sim/race/GrandPrix';
import type { RaceResult } from '../src/sim/race/RaceWorld';

const PLAYER = 'kiro';
const [STARDUST, WONDER] = GRAND_PRIX;
const rivals = CHARACTERS.filter((c) => c.id !== PLAYER);
const player = CHARACTERS.find((c) => c.id === PLAYER)!;

/** 玩家依序拿到指定名次，其餘車手維持固定順序。 */
const play = (ranks: readonly number[], difficulty: DifficultyId = 'normal', cup = STARDUST): GrandPrix =>
  ranks.reduce((gp, rank) => {
    const order = [...rivals.slice(0, rank - 1), player, ...rivals.slice(rank - 1)];
    const results: RaceResult[] = order.map((character, i) => ({ kart: i, rank: i + 1, character, isPlayer: character.id === PLAYER, time: 90 + i, bestLap: 30 }));
    return gp.record(results);
  }, GrandPrix.start({ ...rulesOf(cup), playerId: PLAYER, difficulty }));

test('前三名分別得到金、銀、銅盃', () => {
  expect([1, 2, 3, 4, 8].map(cupFor)).toEqual(['gold', 'silver', 'bronze', null, null]);
  expect(cupFor(undefined)).toBeNull();
});

test('星星門檻遞增，且每個盃賽全勝一定拿得到三顆', () => {
  expect([...GP_STARS]).toEqual([...GP_STARS].sort((a, b) => a - b));
  for (const { tracks } of GRAND_PRIX) expect(starsFor(GP_POINTS[0] * tracks.length)).toBe(3);
  expect([0, GP_STARS[0] - 1, GP_STARS[0], GP_STARS[1], GP_STARS[2]].map(starsFor)).toEqual([0, 0, 1, 2, 3]);
});

test('下一顆星的門檻依目前星數決定，滿星後沒有', () => {
  expect([0, 1, 2, 3].map(nextStarAt)).toEqual([...GP_STARS, null]);
});

describe('大獎賽結算', () => {
  const empty = parseSave(null);

  test('記錄最佳名次與星星，並清除中途進度', () => {
    const { patch, stars, rank, isBest } = gpOutcome({ ...empty, grandPrix: play([1]).snapshot() }, play([1, 1, 1, 1]));
    expect({ stars, rank, isBest }).toEqual({ stars: 3, rank: 1, isBest: true });
    expect(patch).toEqual({ trophies: { normal: 1 }, stars: { normal: 3 }, grandPrix: null });
  });

  test('第一座金盃解鎖鏡像賽道，之後奪冠不再重複通知', () => {
    expect(gpOutcome(empty, play([1, 1, 1, 1], 'easy')).unlocksMirror).toBe(true);
    expect(gpOutcome(empty, play([2, 2, 2, 2])).unlocksMirror).toBe(false);
    expect(gpOutcome({ ...empty, trophies: { easy: 1 } }, play([1, 1, 1, 1])).unlocksMirror).toBe(false);
  });

  test('較差的成績不會蓋掉最佳紀錄，也不影響其他難度', () => {
    const save = { ...empty, trophies: { normal: 1, easy: 2 }, stars: { normal: 3, easy: 1 } };
    const { patch, isBest } = gpOutcome(save, play([5, 5, 5, 5]));
    expect(isBest).toBe(false);
    expect(patch).toMatchObject({ trophies: { normal: 1, easy: 2 }, stars: { normal: 3, easy: 1 } });
  });

  test('第一次就墊底時不算最佳成績', () => {
    expect(gpOutcome(empty, play([8, 8, 8, 8])).isBest).toBe(false);
  });

  test('獎盃與星星分開比較，其中一項進步就算刷新', () => {
    const save = { ...empty, trophies: { normal: 1 }, stars: { normal: 1 } };
    const { patch, isBest } = gpOutcome(save, play([1, 1, 1, 1]));
    expect(isBest).toBe(true);
    expect(patch.stars).toEqual({ normal: 3 });
  });

  test('冠軍的下一個目標是更高難度，最高難度則沒有', () => {
    expect(gpOutcome(empty, play([1, 1, 1, 1])).challenge?.id).toBe('hard');
    expect(gpOutcome(empty, play([1, 1, 1, 1], 'hard')).challenge).toBeNull();
    expect(gpOutcome(empty, play([2, 2, 2, 2])).challenge).toBeNull();
  });

  test('目標說明差多少分', () => {
    // 對手固定順序：第一名對手每場 15 分，玩家每場 12 分
    expect(gpOutcome(empty, play([2, 2, 2, 2])).goal).toContain('12 分');
    expect(gpOutcome(empty, play([8, 8, 8, 8])).goal).toContain('前三名');
    expect(gpOutcome(empty, play([2, 2, 1, 1])).goal).toContain(`${GP_STARS[2] - 54} 分`);
  });
});

describe('大獎賽中途存檔', () => {
  const restore = (raw: unknown, trackIds = rulesOf(STARDUST).trackIds): GrandPrix | null => {
    const { grandPrix } = parseSave(JSON.stringify({ grandPrix: raw }));
    return grandPrix && GrandPrix.restore(grandPrix, { trackIds, field: CHARACTERS, pointTable: GP_POINTS });
  };
  const saved = play([1, 3], 'hard').snapshot();

  test('存檔再讀取後，場次、積分、難度與車手都相同，並能繼續計分', () => {
    const resumed = restore(saved)!;
    expect(resumed).toEqual(play([1, 3], 'hard'));
    expect(resumed.currentTrack).toBe(TRACKS[2].id);
    expect(resumed.player.id).toBe(PLAYER);
  });

  test('賽程或車手名單改變時放棄舊進度', () => {
    expect(restore(saved, ['coral-bay', 'other'])).toBeNull();
    expect(restore({ ...saved, playerId: 'nobody' })).toBeNull();
    expect(restore({ ...saved, standings: saved.standings.slice(1) })).toBeNull();
    expect(restore({ ...saved, standings: [...saved.standings.slice(1), saved.standings[1]] })).toBeNull();
  });

  test.each([
    ['不是物件', 'x'], ['場次為 0', { ...saved, raceIndex: 0 }], ['已經比完', { ...saved, raceIndex: 4 }], ['場次不是整數', { ...saved, raceIndex: 1.5 }],
    ['難度不存在', { ...saved, difficulty: 'insane' }], ['積分無效', { ...saved, standings: saved.standings.map((s) => ({ ...s, points: 'many' })) }],
    ['積分為負', { ...saved, standings: saved.standings.map((s) => ({ ...s, points: -1 })) }], ['缺少積分表', { ...saved, standings: undefined }],
  ])('損毀的進度會被忽略：%s', (_label, raw) => {
    expect(restore(raw)).toBeNull();
  });

  test('舊存檔沒有星星與進度欄位時補上預設值', () => {
    expect(parseSave(JSON.stringify({ trophies: { easy: 1 } }))).toMatchObject({ trophies: { easy: 1 }, stars: {}, grandPrix: null });
  });
});

describe('兩個盃賽', () => {
  const empty = parseSave(null);

  test('賽道不重複，且都在賽道清單中', () => {
    const ids = GRAND_PRIX.flatMap(({ tracks }) => tracks.map((t) => t.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(TRACKS.map((t) => t.id));
  });

  test('獎盃與星星分開記錄，互不覆蓋', () => {
    const save = { ...empty, trophies: { normal: 2 }, stars: { normal: 1 } };
    const { patch, isBest } = gpOutcome(save, play([1, 1, 1, 1], 'normal', WONDER));
    expect(isBest).toBe(true);
    expect(patch).toMatchObject({ trophies: { normal: 2, 'wonder/normal': 1 }, stars: { normal: 1, 'wonder/normal': 3 } });
    expect(parseSave(JSON.stringify(patch))).toMatchObject({ trophies: patch.trophies, stars: patch.stars });
  });

  test('在任一盃奪冠都會解鎖鏡像賽道，之後不再重複通知', () => {
    expect(gpOutcome(empty, play([1, 1, 1, 1], 'easy', WONDER)).unlocksMirror).toBe(true);
    expect(gpOutcome({ ...empty, trophies: { 'wonder/easy': 1 } }, play([1, 1, 1, 1])).unlocksMirror).toBe(false);
  });

  test('中途進度接續後仍是同一個盃賽', () => {
    for (const cup of GRAND_PRIX) {
      const resumed = restoreGrandPrix(play([2], 'easy', cup).snapshot())!;
      expect(grandPrixOf(resumed)).toBe(cup);
      expect(resumed.currentTrack).toBe(cup.tracks[1].id);
    }
  });

  test('賽程不屬於任何盃賽時放棄進度', () => {
    const saved = play([2]).snapshot();
    expect(restoreGrandPrix({ ...saved, trackIds: [...saved.trackIds].reverse() })).toBeNull();
    expect(() => grandPrixOf({ trackIds: ['gone'] })).toThrow('gone');
  });
});

describe('標題畫面的下一個目標', () => {
  const goal = (difficulty: DifficultyId, trophies: Record<string, number>, stars: Record<string, number> = {}): string =>
    nextGoal({ ...parseSave(null), difficulty, trophies, stars });

  test('先拿目前難度的金盃，再補滿星星，兩個盃都達成後往下一個難度', () => {
    expect(goal('normal', {})).toBe('下一個目標：星塵盃「標準」金盃');
    expect(goal('normal', { normal: 1 }, { normal: 2 })).toBe('下一個目標：星塵盃「標準」三顆星');
    expect(goal('normal', { normal: 1 }, { normal: 3 })).toBe('下一個目標：奇境盃「標準」金盃');
    expect(goal('normal', { normal: 1, 'wonder/normal': 1 }, { normal: 3, 'wonder/normal': 3 })).toBe('下一個目標：星塵盃「極速」金盃');
    expect(goal('hard', { hard: 1, 'wonder/hard': 1 }, { hard: 3, 'wonder/hard': 3 })).toBe('下一個目標：星塵盃「休閒」金盃');
  });

  test('全部達成時沒有剩餘目標', () => {
    const all = (value: number): Record<string, number> => Object.fromEntries(RESULT_KEYS.map((key) => [key, value]));
    expect(goal('normal', all(1), all(3))).toContain('全部達成');
  });
});
