import { expect, test } from 'vitest';
import { SIM_DT } from '../src/core/FixedLoop';
import { loopDelta } from '../src/core/math';
import { TRACKS } from '../src/data/tracks';
import type { TrackDef } from '../src/data/types';
import { neutralInput, type Kart } from '../src/sim/kart/Kart';
import { forceRoute, type Route } from './driveRoute';
import { makeWorld } from './helpers';

/** 入口後這個距離兩條路已完全分開，可判斷車子走了哪一條。 */
const CHECK_AT = 100;
const MIN_MISSES = 3;

/** 八車完整比賽：統計走完岔路的比例，以及剛過路口還留在主線的車撞牆的次數。 */
const packStats = (def: TrackDef, route: Route, branchIndex: number) => {
  let entries = 0;
  let passes = 0;
  let wallHits = 0;
  for (const seed of [1, 2, 3]) {
    const world = makeWorld({ seed }, forceRoute(def, route, branchIndex));
    const branch = world.track.branches[branchIndex];
    const pastFork = (kart: Kart): number => loopDelta(branch.fromS, kart.cursor.mainS, world.track.length);
    world.events.on('wallHit', (e) => {
      const kart = world.karts[e.kart];
      if (kart.cursor.ribbon === world.track.main && pastFork(kart) > 30 && pastFork(kart) < 90) wallHits++;
    });
    const before = world.karts.map(pastFork);
    for (let t = 0; t < 300 && world.phase !== 'finished'; t += SIM_DT) {
      world.step(SIM_DT, neutralInput());
      world.karts.forEach((kart, i) => {
        const past = pastFork(kart);
        if (before[i] < CHECK_AT && before[i] > 0 && past >= CHECK_AT) {
          passes++;
          if (kart.cursor.ribbon === branch.ribbon) entries++;
        }
        before[i] = past;
      });
    }
  }
  // 幾乎沒有車錯過時，單一次擦牆不足以代表「一直轉向」
  return { rate: entries / passes, wallsPerMiss: wallHits / Math.max(MIN_MISSES, passes - entries) };
};

test.each(TRACKS.flatMap((def) => def.branches.map((_branch, i) => [`${def.name}第 ${i + 1} 條岔路`, def, i] as const)))('%s：車群中的對手大多照自己的打算選路', (_name, def, branchIndex) => {
  expect(packStats(def, 'main', branchIndex).rate).toBeLessThan(0.1);
  const eager = packStats(def, 'branch', branchIndex);
  expect(eager.rate).toBeGreaterThan(0.6);
  // 錯過入口就該放棄，不能對著隔牆一直轉向
  expect(eager.wallsPerMiss).toBeLessThan(1);
});
