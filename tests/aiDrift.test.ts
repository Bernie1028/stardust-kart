import { expect, test } from 'vitest';
import { SIM_DT } from '../src/core/FixedLoop';
import { CHARACTERS } from '../src/data/characters';
import type { DifficultyDef } from '../src/data/types';
import { AiDriver } from '../src/sim/ai/AiDriver';
import { neutralInput } from '../src/sim/kart/Kart';
import { difficulty, makeWorld, record } from './helpers';

const SECONDS = 70;

/** 單獨跑一段時間，回傳甩尾集滿的次數與前進距離。 */
const drive = (overrides: Partial<DifficultyDef>, seed: number): { tiers: number; progress: number } => {
  const world = makeWorld({ grid: [CHARACTERS[1]], playerIndex: 0, seed });
  const player = world.player!;
  const driver = new AiDriver(player, world, { ...difficulty('normal'), ...overrides });
  const tiers = record(world, 'driftTier');
  const input = neutralInput();
  for (let t = 0; t < SECONDS; t += SIM_DT) {
    driver.think(input, SIM_DT);
    input.useItem = false;
    world.step(SIM_DT, input);
  }
  return { tiers: tiers.length, progress: player.progress };
};

const total = (overrides: Partial<DifficultyDef>, key: 'tiers' | 'progress'): number =>
  [1, 2, 3, 4].reduce((sum, seed) => sum + drive(overrides, seed)[key], 0);

test('不願甩尾的對手整場都不甩', () => {
  expect(total({ aiDrift: 0 }, 'tiers')).toBe(0);
});

test('越常甩尾的對手集氣越多、跑得越遠', () => {
  expect(total({ aiDrift: 0.3 }, 'tiers')).toBeGreaterThan(0);
  expect(total({ aiDrift: 1 }, 'tiers')).toBeGreaterThan(total({ aiDrift: 0.3 }, 'tiers'));
  expect(total({ aiDrift: 1 }, 'progress')).toBeGreaterThan(total({ aiDrift: 0 }, 'progress'));
});

test('難度越高，對手越常甩尾、技術與極速也越高', () => {
  const [easy, normal, hard] = (['easy', 'normal', 'hard'] as const).map(difficulty);
  for (const key of ['aiDrift', 'aiSkill', 'aiPace', 'speedScale'] as const) {
    expect(easy[key]).toBeLessThan(normal[key]);
    expect(normal[key]).toBeLessThan(hard[key]);
  }
});
