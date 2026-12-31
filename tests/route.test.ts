import { describe, expect, test } from 'vitest';
import { wrapAngle } from '../src/core/math';
import { TRACKS } from '../src/data/tracks';
import { Track } from '../src/sim/track/Track';
import { driveRoute, type RouteOptions } from './driveRoute';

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
