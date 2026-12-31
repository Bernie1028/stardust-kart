import { expect, test } from 'vitest';
import { SIM_DT } from '../src/core/FixedLoop';
import { CHARACTERS } from '../src/data/characters';
import { TRACKS } from '../src/data/tracks';
import type { TrackDef } from '../src/data/types';
import { AiDriver } from '../src/sim/ai/AiDriver';
import { neutralInput } from '../src/sim/kart/Kart';
import { difficulty, makeWorld } from './helpers';

const MIN_REWARD = 0.04;
/** 重錘等定時機關使單次成績帶有運氣，取多次平均。 */
const SEEDS = [1, 2, 3, 4];

const finishTime = (track: TrackDef, allowDrift: boolean, seed: number): number => {
  const world = makeWorld({ grid: [CHARACTERS[1]], playerIndex: 0, seed }, track);
  const player = world.player!;
  const driver = new AiDriver(player, world, { ...difficulty('normal'), aiSkill: 0.62, aiDrift: allowDrift ? 1 : 0 });
  const input = neutralInput();
  for (let t = 0; t < 300 && !player.finished; t += SIM_DT) {
    driver.think(input, SIM_DT);
    input.useItem = false;
    world.step(SIM_DT, input);
  }
  return player.finishTime;
};

const averageTime = (track: TrackDef, allowDrift: boolean): number =>
  SEEDS.reduce((sum, seed) => sum + finishTime(track, allowDrift, seed), 0) / SEEDS.length;

test.each(TRACKS.map((track) => [track.name, track] as const))('%s：甩尾明顯快於不甩尾', (_name, track) => {
  expect(averageTime(track, true)).toBeLessThan(averageTime(track, false) * (1 - MIN_REWARD));
});
