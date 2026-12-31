import { describe, expect, test } from 'vitest';
import { SIM_DT } from '../src/core/FixedLoop';
import { loopDelta, wrapAngle } from '../src/core/math';
import { CHARACTERS } from '../src/data/characters';
import { TRACKS } from '../src/data/tracks';
import type { CharacterDef, TrackDef } from '../src/data/types';
import { AiDriver } from '../src/sim/ai/AiDriver';
import { neutralInput, type Kart } from '../src/sim/kart/Kart';
import { applyBoost } from '../src/sim/kart/status';
import { TUNING } from '../src/sim/kart/tuning';
import { Track } from '../src/sim/track/Track';
import { difficulty, makeWorld, record, runToEnd } from './helpers';

export type Route = 'main' | 'branch';
interface RouteOptions { readonly skill?: number; readonly drift?: boolean; readonly boostAtEntry?: boolean; readonly seed?: number; readonly character?: CharacterDef }

/** 過了岔路口才使用加速，兩條路線都已走在自己的路面上。 */
const BOOST_AT = 75;

const forceRoute = (track: TrackDef, route: Route): TrackDef =>
  ({ ...track, branches: track.branches.map((b) => ({ ...b, aiChance: route === 'branch' ? 1 : 0 })) });

/** 單獨跑完全程，固定走主線或岔路。boostAtEntry 在兩條路線的同一位置使用加速道具，才能公平比較。 */
export const driveRoute = (def: TrackDef, route: Route, { skill = 0.62, drift = true, boostAtEntry = false, seed = 2, character = CHARACTERS[1] }: RouteOptions = {}) => {
  const world = makeWorld({ grid: [character], playerIndex: 0, seed }, forceRoute(def, route));
  const player = world.player!;
  const driver = new AiDriver(player, world, { ...difficulty('normal'), aiSkill: skill, aiDrift: drift ? 1 : 0 });
  const input = neutralInput();
  const walls = record(world, 'wallHit');
  const tiers = record(world, 'driftTier');
  const falls = record(world, 'fall');
  const [branch] = world.track.branches;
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
    if (player.cursor.ribbon !== world.track.main) branchTime += SIM_DT;
  }
  return { finished: player.finished, time: player.finishTime, walls: walls.length, falls: falls.length, tiers: [1, 2, 3].map((n) => tiers.filter((e) => e.tier === n).length), branchTime };
};

/** 入口後這個距離兩條路已完全分開，可判斷車子走了哪一條。 */
const CHECK_AT = 100;
const MAX_ENTRY_ANGLE = Math.PI / 6;
const MAX_OVERLAP_SECONDS = 1;
/** 每圈都完整走過岔路時的最短秒數。 */
const MIN_BRANCH_SECONDS = 5;
/** 每圈秒差（岔路減主線）的允許範圍：太省會讓主線沒人走，太慢則沒人走岔路。 */
const GAIN_RANGE = [-3, 2] as const;

describe.each(TRACKS.map((t) => [t.name, t] as const))('%s 的岔路', (_name, def) => {
  test('入口與出口順著主線方向', () => {
    const { main, branches } = new Track(def);
    for (const { ribbon, fromS, toS } of branches) {
      expect(Math.abs(wrapAngle(ribbon.yawAt(10) - main.yawAt(fromS + 10)))).toBeLessThan(MAX_ENTRY_ANGLE);
      expect(Math.abs(wrapAngle(ribbon.yawAt(ribbon.length - 10) - main.yawAt(toS - 10)))).toBeLessThan(MAX_ENTRY_ANGLE);
    }
  });

  test.each([['不甩尾', false], ['會甩尾', true]])('%s的車手能順利走完，且與主線各有取捨', (_label, drift) => {
    const main = driveRoute(def, 'main', { drift });
    const branch = driveRoute(def, 'branch', { drift });
    const gain = (branch.time - main.time) / def.laps;
    expect(main.finished && branch.finished).toBe(true);
    // 入口處兩條路重疊，貼內線時會短暫算在岔路上
    expect(main.branchTime).toBeLessThan(def.laps * MAX_OVERLAP_SECONDS);
    expect(branch.branchTime).toBeGreaterThan(def.laps * MIN_BRANCH_SECONDS);
    expect(branch.falls).toBe(0);
    expect(gain).toBeGreaterThan(GAIN_RANGE[0]);
    expect(gain).toBeLessThan(GAIN_RANGE[1]);
  });
});

describe('電腦車手在霓虹天際很少掉出賽道', () => {
  const neon = TRACKS.find((track) => track.id === 'neon-skyway')!;

  test.each([['easy'], ['normal'], ['hard']] as const)('難度 %s：八車比賽平均每場不到一次', (level) => {
    const seeds = [1, 2, 3, 4, 5, 6];
    const falls = seeds.reduce((sum, seed) => {
      const world = makeWorld({ seed, difficulty: difficulty(level) }, neon);
      const events = record(world, 'fall');
      runToEnd(world);
      return sum + events.length;
    }, 0);
    expect(falls).toBeLessThan(seeds.length);
  });

  test('每位角色獨自甩尾過彎，都不會從沒有護欄的內側衝出去', () => {
    const falls = CHARACTERS.flatMap((character) => [1, 2, 3].map((seed) => driveRoute(neon, 'main', { seed, character }).falls));
    expect(falls.reduce((sum, n) => sum + n)).toBe(0);
  });
});

const MIN_MISSES = 3;

/** 八車完整比賽：統計走完岔路的比例，以及剛過路口還留在主線的車撞牆的次數。 */
const packStats = (def: TrackDef, aiChance: number) => {
  let entries = 0;
  let passes = 0;
  let wallHits = 0;
  for (const seed of [1, 2, 3]) {
    const world = makeWorld({ seed }, { ...def, branches: def.branches.map((b) => ({ ...b, aiChance })) });
    const [branch] = world.track.branches;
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

test.each(TRACKS.map((t) => [t.name, t] as const))('%s：車群中的對手大多照自己的打算選路', (_name, def) => {
  expect(packStats(def, 0).rate).toBeLessThan(0.1);
  const eager = packStats(def, 1);
  expect(eager.rate).toBeGreaterThan(0.6);
  // 錯過入口就該放棄，不能對著隔牆一直轉向
  expect(eager.wallsPerMiss).toBeLessThan(1);
});

/** 岔路報表：ROUTE=1 npx vitest run --disable-console-intercept --reporter=verbose tests/route.test.ts */
test.runIf(process.env.ROUTE).each(TRACKS.map((t) => [t.name, t] as const))('岔路報表 %s', (name, def) => {
  const track = new Track(def);
  const [b] = track.branches;
  const deg = (v: number): string => `${Math.abs(Math.round((wrapAngle(v) * 180) / Math.PI))}°`;
  const at = (offset: number): string => deg(b.ribbon.yawAt(offset) - track.main.yawAt(b.fromS + offset));
  const out = (offset: number): string => deg(b.ribbon.yawAt(b.ribbon.length - offset) - track.main.yawAt(b.toS - offset));
  const curve = Math.max(...b.ribbon.curvature);
  const low = Math.min(...b.ribbon.curvature);
  console.log(`${name} 主線${b.span.toFixed(0)}m 岔路${b.ribbon.length.toFixed(0)}m 入口角${at(1)}/${at(10)} 出口角${out(1)}/${out(10)} 曲率${low.toFixed(3)}~${curve.toFixed(3)}`);
  const cases: [string, RouteOptions][] = [['不甩', { drift: false }], ['不甩+加速', { drift: false, boostAtEntry: true }], ['甩0.62', {}], ['甩0.62+加速', { boostAtEntry: true }], ['甩1.0', { skill: 1 }]];
  for (const [label, options] of cases) {
    const runs = [1, 2, 3].map((seed) => [driveRoute(def, 'main', { ...options, seed }), driveRoute(def, 'branch', { ...options, seed })] as const);
    const mean = (pick: (r: (typeof runs)[number]) => number): number => runs.reduce((sum, r) => sum + pick(r), 0) / runs.length;
    const [m, br] = runs[0];
    console.log(`  ${label.padEnd(8)} 主線${mean((r) => r[0].time).toFixed(1)} 岔路${mean((r) => r[1].time).toFixed(1)} 每圈差${(mean((r) => r[1].time - r[0].time) / 3).toFixed(2)}s 撞牆${m.walls}/${br.walls} 掉落${m.falls}/${br.falls} 甩尾階${m.tiers}/${br.tiers} 岔路秒${br.branchTime.toFixed(0)}`);
  }
});
