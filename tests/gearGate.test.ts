import { describe, expect, test } from 'vitest';
import { DRAFT_TRACKS } from '../src/data/tracks/drafts';
import { mirrorOf } from '../src/data/tracks/mirror';
import type { TrackDef } from '../src/data/types';
import { createGearGates, DECISION_DISTANCE, GEAR_WINDOWS, isGearSolid } from '../src/sim/race/gearGate';
import type { RaceWorld } from '../src/sim/race/RaceWorld';
import { GearPlanner } from '../src/sim/ai/GearPlanner';
import type { Entity } from '../src/sim/items/entities';
import { neutralInput } from '../src/sim/kart/Kart';
import { Track } from '../src/sim/track/Track';
import { driveRoute } from './driveRoute';
import { difficulty, makeWorld, record, run, runToEnd } from './helpers';

const FACTORY = DRAFT_TRACKS.find((t) => t.id === 'clockwork-factory')!;
const track = new Track(FACTORY);
const [gear] = createGearGates(track);
const LANES = [-8, -4, 0, 4, 8];

const placeAt = (world: RaceWorld, s: number, lateral: number, speed: number): void => {
  const { main } = world.track;
  const p = { x: 0, y: 0, z: 0 };
  main.pointAt(s, lateral, p);
  const kart = world.player!;
  kart.place(p.x, p.y, p.z, main.yawAt(s));
  world.track.copyCursor(world.track.createCursor(p.x, p.z), kart.cursor);
  kart.speed = speed;
};

const solo = (def: TrackDef = FACTORY): RaceWorld => {
  const world = makeWorld({ grid: [makeWorld().setup.grid[1]], playerIndex: 0, mode: 'timeTrial' }, def);
  run(world, 4, {});
  return world;
};

/** 等到指定位置的齒輪狀態剛變成 solid。 */
const waitFor = (world: RaceWorld, lateral: number, solid: boolean): void => {
  for (let i = 0; i < 600 && isGearSolid(world.gearGates[0], world.time, lateral) === solid; i++) run(world, 1 / 60, {});
  for (let i = 0; i < 600 && isGearSolid(world.gearGates[0], world.time, lateral) !== solid; i++) run(world, 1 / 60, {});
};

describe('阻斷路線的巨大齒輪', () => {
  test('每個位置輪流開放與阻斷，等待時間都不長', () => {
    for (const lane of LANES) {
      const { period } = gear;
      const states = Array.from({ length: 300 }, (_, i) => isGearSolid(gear, (i / 100) * period, lane));
      const open = states.filter((solid) => !solid).length / states.length;
      expect(open).toBeGreaterThan(0.35);
      expect(open).toBeLessThan(0.65);
      let longest = 0;
      states.reduce((streak, solid) => { const next = solid ? streak + 1 : 0; longest = Math.max(longest, next); return next; }, 0);
      expect((longest / 100) * period).toBeLessThan(3.2);
    }
  });

  test('會有整條路都被擋住的時刻，也有整條路都暢通的時刻', () => {
    const at = Array.from({ length: 200 }, (_, i) => LANES.map((lane) => isGearSolid(gear, (i / 200) * gear.period, lane)));
    expect(at.some((lanes) => lanes.every(Boolean))).toBe(true);
    expect(at.some((lanes) => !lanes.some(Boolean))).toBe(true);
  });

  /** 由助跑起點以指定車速出發；回傳掉落與撞擊次數。 */
  const jump = (world: RaceWorld, speed: number, lateral = 0): { falls: number; bumps: number } => {
    const falls = record(world, 'fall');
    const bumps = record(world, 'wallHit');
    placeAt(world, gear.s - gear.runUp, lateral, speed);
    run(world, 2.4, { throttle: 1 });
    return { falls: falls.length, bumps: bumps.length };
  };

  test.each([0, 10, 20, 31, 40])('窗口打開時，以每秒 %i 公尺助跑都飛得過斷口', (speed) => {
    // 固定不轉動，只看跳躍本身
    const still = { ...FACTORY, gearGates: [{ ...FACTORY.gearGates![0], period: 1e9 }] };
    for (const lane of [-5, 0, 5]) {
      const world = solo(still);
      expect(jump(world, speed, lane), `橫向 ${lane}`).toEqual({ falls: 0, bumps: 0 });
      expect(world.player!.cursor.s).toBeGreaterThan(track.main.distanceAt(FACTORY.gaps[0].to));
    }
  });

  test('撞上實心部分會彈回並掉進斷口，之後在對岸重生', () => {
    const shut = { ...FACTORY, gearGates: [{ ...FACTORY.gearGates![0], period: 1e9, phase: 0.5 }] };
    const world = solo(shut);
    const falls = record(world, 'fall');
    expect(jump(world, 31).bumps).toBeGreaterThan(0);
    run(world, 3, {});
    expect(falls).toHaveLength(1);
    expect(world.player!.cursor.s).toBeGreaterThan(track.main.distanceAt(FACTORY.gaps[0].to));
    expect(world.player!.respawn).toBe(0);
  });

  test('只是一直踩油門也過得去，不會永遠卡住', () => {
    for (let wait = 0; wait < gear.period; wait += 0.5) {
      const world = solo();
      run(world, wait, {});
      placeAt(world, gear.s - 60, 0, 25);
      run(world, 7, { throttle: 1 });
      expect(world.player!.cursor.s, `等待 ${wait} 秒`).toBeGreaterThan(gear.s);
    }
  });

  const shoot = (solid: boolean): { world: RaceWorld; disc: Entity } => {
    const world = solo();
    waitFor(world, 0, solid);
    placeAt(world, gear.s - 14, 0, 0);
    const kart = world.player!;
    const disc = world.spawnEntity('disc', kart, kart.x, world.gearGates[0].y, kart.z);
    disc.vx = Math.sin(kart.yaw) * 50;
    disc.vz = Math.cos(kart.yaw) * 50;
    run(world, 0.4, {});
    return { world, disc };
  };

  test('飛射道具會被實心部分彈回，窗口打開時可以穿過', () => {
    expect(shoot(true).disc.cursor.s).toBeLessThan(gear.s);
    expect(shoot(false).disc.cursor.s).toBeGreaterThan(gear.s);
  });

  test('鏡像賽道的齒輪往反方向轉，開放時機左右對調', () => {
    const [mirrored] = createGearGates(new Track(mirrorOf(FACTORY)));
    for (let t = 0; t < gear.period; t += 0.23) for (const lane of LANES) expect(isGearSolid(mirrored, t, -lane)).toBe(isGearSolid(gear, t, lane));
  });

  test('齒輪在斷口正中央，加速板鋪滿助跑段，落地後有空間才遇到下一個機關', () => {
    const { main } = track;
    const at = (param: number): number => main.distanceAt(param);
    const [gap] = FACTORY.gaps;
    expect(Math.abs((at(gap.from) + at(gap.to)) / 2 - gear.s)).toBeLessThan(1);
    const pads = track.pads.filter((pad) => pad.s > gear.s - gear.runUp + 2 && pad.s < gear.s - gear.runUp + DECISION_DISTANCE);
    expect(pads).toHaveLength(3);
    expect(gear.s - gear.runUp - at(FACTORY.branches[0].to)).toBeGreaterThan(60);
    for (const { at: param } of FACTORY.hammers!) expect(at(param) > at(gap.to) && at(param) < at(gap.to) + 60).toBe(false);
    expect(GEAR_WINDOWS).toBe(3);
  });
});

describe('對手面對齒輪', () => {
  test.each([1, 2, 3, 4])('種子 %i：全員完賽，很少硬撞', (seed) => {
    const world = makeWorld({ seed }, FACTORY);
    const [gate] = world.gearGates;
    const falls = record(world, 'fall');
    let bumps = 0;
    world.events.on('wallHit', (e) => {
      const { cursor } = world.karts[e.kart];
      if (cursor.ribbon === world.track.main && Math.abs(cursor.s - gate.s) < 6) bumps++;
    });
    runToEnd(world);
    expect(world.karts.every((k) => k.finished)).toBe(true);
    // 八輛車跑三圈共 24 次通過
    expect(bumps).toBeLessThan(12);
    expect(falls.length).toBeLessThan(9);
  });

  test('停在齒輪前等待時不踩油門往前蹭', () => {
    const world = makeWorld({ grid: [makeWorld().setup.grid[1]], playerIndex: 0, mode: 'timeTrial' }, FACTORY);
    run(world, 4, {});
    placeAt(world, gear.s - gear.runUp - 1, 0, 0);
    const planner = new GearPlanner(world.player!, world, difficulty('normal'));
    for (let i = 0; i < 600 && !planner.isWaiting; i++) {
      run(world, 1 / 60, {});
      planner.chooseLane(0);
    }
    const input = { ...neutralInput(), throttle: 1 };
    planner.pace(input);
    expect(planner.isWaiting).toBe(true);
    expect(input.throttle).toBe(0);
  });

  test('單獨行駛時大多能不停車穿過', () => {
    const withGear = driveRoute(FACTORY, 'main');
    const without = driveRoute({ ...FACTORY, gearGates: [] }, 'main');
    expect(withGear.finished).toBe(true);
    expect(withGear.time - without.time).toBeLessThan(6);
  });
});
