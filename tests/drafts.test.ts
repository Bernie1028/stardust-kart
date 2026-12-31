import { describe, expect, test } from 'vitest';
import { CORAL_BAY } from '../src/data/tracks/coralBay';
import { DRAFT_TRACKS } from '../src/data/tracks/drafts';
import type { TrackDef } from '../src/data/types';
import { createHammers, HAMMER_CYCLE, hammerDrop, hammerWarning, isHammerDeadly } from '../src/sim/race/hammers';
import { RoadRoll } from '../src/render/track/RoadRoll';
import { Track } from '../src/sim/track/Track';
import { LIGHT_GRAVITY } from '../src/sim/track/zones';
import { driveRoute } from './driveRoute';
import { difficulty, makeSolo, makeWorld, record, run, runToEnd } from './helpers';

const travelled = (track: TrackDef): number => {
  const world = makeSolo(track);
  run(world, 4, { throttle: 1 });
  const before = world.player!.progress;
  run(world, 1, { throttle: 1 });
  return world.player!.progress - before;
};

describe('推力區', () => {
  const withFlow = (speed: number): TrackDef => ({ ...CORAL_BAY, flows: [{ from: 0, to: 3, speed }] });

  test('順流比較快、逆流比較慢，差距等於流速', () => {
    const still = travelled(CORAL_BAY);
    expect(travelled(withFlow(6)) - still).toBeCloseTo(6, 0);
    expect(travelled(withFlow(-6)) - still).toBeCloseTo(-6, 0);
  });

  test('左右分流時依所在的一側決定方向', () => {
    const track = new Track({ ...CORAL_BAY, flows: [{ from: 0, to: 1, speed: 6, left: -1, right: 0 }, { from: 0, to: 1, speed: -6, left: 0, right: 1 }] });
    expect([-4, 4].map((lateral) => track.flowAt(track.main, 10, lateral))).toEqual([6, -6]);
    expect(track.flowAt(track.main, track.main.distanceAt(2), 4)).toBe(0);
  });
});

describe('重錘', () => {
  const HAMMER = { at: 0.2, lane: 0, halfWidth: 3, period: 4, phase: 0 };
  const [hammer] = createHammers(new Track({ ...CORAL_BAY, hammers: [HAMMER] }));

  test('落下前先預告，貼地時才會打中', () => {
    expect(isHammerDeadly(hammer, 4 * HAMMER_CYCLE.warn)).toBe(false);
    expect(hammerWarning(hammer, 4 * 0.6)).toBeGreaterThan(0.8);
    expect(hammerDrop(hammer, 4 * 0.6)).toBe(0);
    expect(hammerDrop(hammer, 4 * 0.7)).toBe(1);
    expect(isHammerDeadly(hammer, 4 * 0.7)).toBe(true);
    // 剛開始落下時錘頭還在高處，看起來沒碰到就不該算打中
    expect(isHammerDeadly(hammer, 4 * 0.625)).toBe(false);
    expect((HAMMER_CYCLE.fall - HAMMER_CYCLE.warn) * 3).toBeGreaterThan(0.5);
  });

  test.each([[0, true], [0.9, false]])('停在橫向 %s 時被打中：%s', (lane, expected) => {
    const world = makeWorld({ grid: [makeWorld().setup.grid[1]], playerIndex: 0, mode: 'timeTrial' }, { ...CORAL_BAY, hammers: [HAMMER] });
    run(world, 4, {});
    const { main } = world.track;
    const s = main.distanceAt(HAMMER.at);
    const p = { x: 0, y: 0, z: 0 };
    main.pointAt(s, lane * main.hw[0], p);
    world.player!.place(p.x, p.y, p.z, main.yawAt(s));
    world.track.copyCursor(world.track.createCursor(p.x, p.z), world.player!.cursor);
    const hits = record(world, 'hit');
    run(world, 4, {});
    expect(hits.length > 0).toBe(expected);
  });
});

test('低重力只在指定路段生效', () => {
  const track = new Track({ ...CORAL_BAY, lightGravity: [{ from: 2, to: 3 }] });
  const at = (param: number): number => {
    const p = { x: 0, y: 0, z: 0 };
    track.main.pointAt(track.main.distanceAt(param), 0, p);
    return track.gravityAt(track.createCursor(p.x, p.z));
  };
  expect([at(1), at(2.5), at(4)]).toEqual([1, LIGHT_GRAVITY, 1]);
});

test('低重力不影響岔路', () => {
  const track = new Track({ ...CORAL_BAY, lightGravity: [{ from: 0, to: CORAL_BAY.points.length - 1 }] });
  const { ribbon } = track.branches[0];
  const i = ribbon.count >> 1;
  const cursor = track.createCursor(ribbon.px[i], ribbon.pz[i]);
  expect(track.gravityAt(cursor)).toBe(LIGHT_GRAVITY);
  expect(track.gravityAt({ ...cursor, ribbon })).toBe(1);
});

test.each([0, 1])('慢速在星環第 %i 個斷口前起跳甩尾，仍能靠低重力飛越', (index) => {
  const def = DRAFT_TRACKS.find((t) => t.id === 'star-ring')!;
  for (const before of [5, 7, 9, 11]) {
    const world = makeWorld({ grid: [makeWorld().setup.grid[1]], playerIndex: 0, mode: 'timeTrial' }, def);
    run(world, 4, {});
    const { main } = world.track;
    const gapS = main.distanceAt(def.gaps[index].from);
    const kart = world.player!;
    const p = { x: 0, y: 0, z: 0 };
    main.pointAt(gapS - 45, 0, p);
    kart.place(p.x, p.y, p.z, main.yawAt(gapS - 45));
    world.track.copyCursor(world.track.createCursor(p.x, p.z), kart.cursor);
    kart.speed = 20;
    kart.paceScale = 0.8;
    const falls = record(world, 'fall');
    while (kart.cursor.mainS < gapS - before) run(world, 1 / 60, { throttle: 1 });
    run(world, 1 / 60, { throttle: 1, drift: true });
    run(world, 2, { throttle: 1 });
    expect(falls).toHaveLength(0);
  }
});

describe.each(DRAFT_TRACKS.map((def) => [def.name, def] as const))('草稿 %s', (_name, def) => {
  test.each(['easy', 'normal', 'hard'] as const)('難度 %s：全員完賽，很少掉落', (id) => {
    const world = makeWorld({ difficulty: difficulty(id), seed: 11 }, def);
    const falls = record(world, 'fall');
    const hammered = record(world, 'hit');
    const duration = runToEnd(world);
    const results = world.results();
    expect(world.karts.every((kart) => kart.finished)).toBe(true);
    expect(duration).toBeGreaterThan(80);
    expect(duration).toBeLessThan(200);
    expect(results[7].time - results[0].time).toBeLessThan(35);
    expect(falls.length).toBeLessThan(10);
    // 八輛車跑三圈，每輛每圈平均被機關打中不到一次
    expect(hammered.filter((e) => e.cause === 'hazard').length).toBeLessThan(24);
  });

  test('岔路走得通，兩條路線的時間接近', () => {
    // 橫切路面的齒輪在兩條路線匯合之後，等待時間與選哪條路無關
    const [main, branch] = (['main', 'branch'] as const).map((route) => driveRoute({ ...def, gearGates: [] }, route));
    expect(main.finished && branch.finished).toBe(true);
    expect(Math.abs(main.time - branch.time)).toBeLessThan(9);
  });
});

test('星環軌道的翻滾路段避開斷口、跳台與起跑區', () => {
  const def = DRAFT_TRACKS.find((t) => t.id === 'star-ring')!;
  const track = new Track(def);
  const roll = RoadRoll.of(track)!;
  expect(roll.to).toBeLessThan(track.length - 60);
  for (let s = roll.from; s <= roll.to; s += track.main.step) {
    const i = track.main.indexAt(s);
    expect(Math.abs(track.main.curvature[i])).toBeLessThan(0.02);
    expect(track.isGapAt(s)).toBe(false);
    expect(track.isInsideOther(track.main, track.main.px[i], track.main.py[i], track.main.pz[i], 15)).toBe(false);
  }
});
