import { SIM_DT } from '../src/core/FixedLoop';
import { CHARACTERS } from '../src/data/characters';
import type { CharacterDef, TrackDef } from '../src/data/types';
import { AiDriver } from '../src/sim/ai/AiDriver';
import { neutralInput } from '../src/sim/kart/Kart';
import { applyBoost } from '../src/sim/kart/status';
import { TUNING } from '../src/sim/kart/tuning';
import { difficulty, makeWorld, record } from './helpers';

export type Route = 'main' | 'branch';
export interface RouteOptions { readonly skill?: number; readonly drift?: boolean; readonly boostAtEntry?: boolean; readonly seed?: number; readonly character?: CharacterDef; readonly branchIndex?: number }

/** 過了岔路口才使用加速，兩條路線都已走在自己的路面上。 */
const BOOST_AT = 75;

export const forceRoute = (track: TrackDef, route: Route, branchIndex: number): TrackDef =>
  ({ ...track, branches: track.branches.map((b, i) => ({ ...b, aiChance: route === 'branch' && i === branchIndex ? 1 : 0 })) });

/** 單獨跑完全程，固定走主線或岔路。boostAtEntry 在兩條路線的同一位置使用加速道具，才能公平比較。 */
export const driveRoute = (def: TrackDef, route: Route, { skill = 0.62, drift = true, boostAtEntry = false, seed = 2, character = CHARACTERS[1], branchIndex = 0 }: RouteOptions = {}) => {
  const world = makeWorld({ grid: [character], playerIndex: 0, seed }, forceRoute(def, route, branchIndex));
  const player = world.player!;
  const driver = new AiDriver(player, world, { ...difficulty('normal'), aiSkill: skill, aiDrift: drift ? 1 : 0 });
  const input = neutralInput();
  const walls = record(world, 'wallHit');
  const tiers = record(world, 'driftTier');
  const falls = record(world, 'fall');
  const branch = world.track.branches[branchIndex];
  let boostedLap = -1;
  let branchTime = 0;
  for (let t = 0; t < 300 && !player.finished; t += SIM_DT) {
    driver.think(input, SIM_DT);
    input.useItem = false;
    const past = player.cursor.mainS - branch.fromS;
    if (boostAtEntry && past > BOOST_AT && past < BOOST_AT + 20 && boostedLap !== player.lap) {
      boostedLap = player.lap;
      applyBoost(player, 'item', TUNING.itemBoost, world);
    }
    world.step(SIM_DT, input);
    if (player.cursor.ribbon === branch.ribbon) branchTime += SIM_DT;
  }
  return { finished: player.finished, time: player.finishTime, walls: walls.length, falls: falls.length, tiers: [1, 2, 3].map((n) => tiers.filter((e) => e.tier === n).length), branchTime };
};
