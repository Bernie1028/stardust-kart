import { describe, expect, test } from 'vitest';
import { CHARACTERS } from '../src/data/characters';
import { TRACKS } from '../src/data/tracks';
import { driveRoute } from './driveRoute';
import { difficulty, makeWorld, record, runToEnd } from './helpers';

/** 跨平台的浮點差異會讓比賽走向不同，次數會有起伏；修正前為每 6 場 13 到 26 次。 */
const MAX_FALLS = 10;

describe('電腦車手在霓虹天際很少掉出賽道', () => {
  const neon = TRACKS.find((track) => track.id === 'neon-skyway')!;

  test.each([['easy'], ['normal'], ['hard']] as const)('難度 %s：八車比賽偶爾才有人掉落', (level) => {
    const seeds = [1, 2, 3, 4, 5, 6];
    const falls = seeds.reduce((sum, seed) => {
      const world = makeWorld({ seed, difficulty: difficulty(level) }, neon);
      const events = record(world, 'fall');
      runToEnd(world);
      return sum + events.length;
    }, 0);
    expect(falls).toBeLessThan(MAX_FALLS);
  });

  test('每位角色獨自甩尾過彎，都不會從沒有護欄的內側衝出去', () => {
    const falls = CHARACTERS.flatMap((character) => [1, 2, 3].map((seed) => driveRoute(neon, 'main', { seed, character }).falls));
    expect(falls.reduce((sum, n) => sum + n)).toBe(0);
  });
});
