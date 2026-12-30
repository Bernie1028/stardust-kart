import { expect, test } from 'vitest';
import { CHARACTERS } from '../src/data/characters';
import { GP_POINTS } from '../src/data/difficulty';
import { GrandPrix } from '../src/sim/race/GrandPrix';
import type { RaceResult } from '../src/sim/race/RaceWorld';

const finish = (order: readonly number[]): RaceResult[] =>
  order.map((c, i) => ({ kart: c, rank: i + 1, character: CHARACTERS[c], isPlayer: c === 1, time: 100 + i, bestLap: 30 }));

test('依名次累計積分並排序，且不修改先前狀態', () => {
  const start = GrandPrix.start({ trackIds: ['a', 'b'], field: CHARACTERS, playerId: 'kiro', difficulty: 'normal', pointTable: GP_POINTS });
  const first = start.record(finish([1, 0, 2, 3, 4, 5, 6, 7]));
  const second = first.record(finish([0, 1, 2, 3, 4, 5, 6, 7]));

  expect(start.standings.every((s) => s.points === 0)).toBe(true);
  expect(first.playerRank).toBe(1);
  expect(first.currentTrack).toBe('b');
  expect(first.isOver).toBe(false);
  expect(second.isOver).toBe(true);
  // 同分時由最近一場名次較好者領先
  expect(second.standings.slice(0, 2).map((s) => [s.character.id, s.points])).toEqual([['momo', 27], ['kiro', 27]]);
});
