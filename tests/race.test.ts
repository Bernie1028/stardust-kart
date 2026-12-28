import { describe, expect, test } from 'vitest';
import { TRACKS } from '../src/data/tracks';
import { SIM_DT } from '../src/core/FixedLoop';
import { neutralInput } from '../src/sim/kart/Kart';
import { difficulty, makeWorld, record, run, runToEnd } from './helpers';

describe.each(TRACKS.map((t) => [t.name, t] as const))('整場模擬 %s', (_name, track) => {
  test.each(['easy', 'normal', 'hard'] as const)('難度 %s：全員完賽且差距合理', (id) => {
    const world = makeWorld({ difficulty: difficulty(id), seed: 11 }, track);
    const finishes = record(world, 'finish');
    const duration = runToEnd(world);
    expect(finishes).toHaveLength(8);
    expect(finishes.map((f) => f.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(duration).toBeGreaterThan(80);
    expect(duration).toBeLessThan(200);
    const results = world.results();
    expect(results[7].time - results[0].time).toBeLessThan(35);
  });
});

describe('比賽流程', () => {
  test('倒數期間不能移動，倒數事件依序發出', () => {
    const world = makeWorld({ playerIndex: 0 });
    const counts = record(world, 'countdown');
    const startX = world.player!.z;
    run(world, 3.4, { throttle: 1 });
    expect(world.player!.z).toBe(startX);
    expect(counts.map((c) => c.value)).toEqual([3, 2, 1]);
  });

  test('來回穿越起點線不會增加圈數', () => {
    const world = makeWorld({ playerIndex: 0, mode: 'timeTrial', grid: [makeWorld().setup.grid[0]] });
    const laps = record(world, 'lap');
    run(world, 4, {});
    for (let i = 0; i < 4; i++) {
      run(world, 1.6, { throttle: 1 });
      run(world, 4.5, { brake: 1 });
    }
    expect(laps).toHaveLength(0);
  });

  test('玩家完賽即結束，並估算其他人的時間', () => {
    const world = makeWorld({ playerIndex: 0 });
    run(world, 30, {});
    const player = world.player!;
    player.progress = world.raceLength - 1;
    player.bestProgress = player.progress;
    player.lap = 2;
    const p = { x: 0, y: 0, z: 0 };
    world.track.main.pointAt(world.track.length - 1, 0, p);
    player.place(p.x, p.y, p.z, world.track.main.yawAt(world.track.length - 1));
    player.cursor.index = world.track.main.count - 1;
    player.speed = 25;
    for (let i = 0; i < 120 && world.phase !== 'finished'; i++) world.step(SIM_DT, { ...neutralInput(), throttle: 1 });
    expect(world.phase).toBe('finished');
    const results = world.results();
    expect(results[0].isPlayer).toBe(true);
    expect(results.every((r) => Number.isFinite(r.time))).toBe(true);
  });

  test('計時賽沒有道具箱，開場給三連噴射', () => {
    const world = makeWorld({ playerIndex: 0, mode: 'timeTrial', grid: [makeWorld().setup.grid[0]] });
    expect(world.pickups.every((p) => p.kind === 'coin')).toBe(true);
    expect(world.player!.items[0]).toEqual({ id: 'turbo3', uses: 3 });
  });
});
