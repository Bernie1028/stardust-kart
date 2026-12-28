import { CHARACTERS } from '../src/data/characters';
import { DIFFICULTIES } from '../src/data/difficulty';
import { CORAL_BAY } from '../src/data/tracks/coralBay';
import type { DifficultyId, TrackDef } from '../src/data/types';
import { SIM_DT } from '../src/core/FixedLoop';
import type { SimEvent } from '../src/sim/events';
import { neutralInput, type KartInput } from '../src/sim/kart/Kart';
import { RaceWorld, type RaceSetup } from '../src/sim/race/RaceWorld';

export const difficulty = (id: DifficultyId) => DIFFICULTIES.find((d) => d.id === id)!;

export const makeWorld = (overrides: Partial<RaceSetup> = {}, track: TrackDef = CORAL_BAY): RaceWorld =>
  new RaceWorld({ track, difficulty: difficulty('normal'), grid: CHARACTERS, playerIndex: -1, mode: 'race', seed: 7, ...overrides });

/** 單人、無道具的乾淨環境，且已經開跑。 */
export const makeSolo = (track: TrackDef = CORAL_BAY): RaceWorld => {
  const world = makeWorld({ grid: [CHARACTERS[1]], playerIndex: 0, mode: 'timeTrial' }, track);
  run(world, 4, {});
  return world;
};

export const run = (world: RaceWorld, seconds: number, input: Partial<KartInput>): void => {
  const full = { ...neutralInput(), ...input };
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) world.step(SIM_DT, full);
};

export const record = <T extends SimEvent['type']>(world: RaceWorld, type: T): Extract<SimEvent, { type: T }>[] => {
  const events: Extract<SimEvent, { type: T }>[] = [];
  world.events.on(type, (e) => events.push(e));
  return events;
};

export const runToEnd = (world: RaceWorld, limitSeconds = 400): number => {
  let t = 0;
  while (world.phase !== 'finished' && t < limitSeconds) {
    world.step(SIM_DT, neutralInput());
    t += SIM_DT;
  }
  return t;
};
