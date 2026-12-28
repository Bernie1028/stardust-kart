import { expect, test } from 'vitest';
import { SIM_DT } from '../src/core/FixedLoop';
import { CHARACTERS } from '../src/data/characters';
import { TRACKS } from '../src/data/tracks';
import type { TrackDef } from '../src/data/types';
import { AiDriver } from '../src/sim/ai/AiDriver';
import { neutralInput } from '../src/sim/kart/Kart';
import { difficulty, makeWorld } from './helpers';

const MIN_REWARD = 0.04;

const finishTime = (track: TrackDef, allowDrift: boolean): number => {
  const world = makeWorld({ grid: [CHARACTERS[1]], playerIndex: 0, seed: 2 }, track);
  const player = world.player!;
  const driver = new AiDriver(player, world, { ...difficulty('normal'), aiSkill: 0.62 });
  const input = neutralInput();
  for (let t = 0; t < 300 && !player.finished; t += SIM_DT) {
    driver.think(input, SIM_DT);
    input.useItem = false;
    if (!allowDrift) input.drift = false;
    world.step(SIM_DT, input);
  }
  return player.finishTime;
};

test.each(TRACKS.map((track) => [track.name, track] as const))('%s：甩尾明顯快於不甩尾', (_name, track) => {
  expect(finishTime(track, true)).toBeLessThan(finishTime(track, false) * (1 - MIN_REWARD));
});
