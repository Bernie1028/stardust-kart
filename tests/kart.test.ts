import { describe, expect, test } from 'vitest';
import { CHARACTERS } from '../src/data/characters';
import { AURORA_PEAK } from '../src/data/tracks/auroraPeak';
import { NEON_SKYWAY } from '../src/data/tracks/neonSkyway';
import { applyBoost, hitKart } from '../src/sim/kart/status';
import { driftSteerFor, driftTurnRate } from '../src/sim/kart/drift';
import { wrapAngle } from '../src/core/math';
import { TUNING } from '../src/sim/kart/tuning';
import { makeSolo, makeWorld, record, run } from './helpers';

const kartOf = (world: ReturnType<typeof makeSolo>) => world.player!;

describe('加速與地形', () => {
  test('踩油門會達到但不超過極速', () => {
    const world = makeSolo();
    run(world, 3, { throttle: 1 });
    expect(kartOf(world).speed).toBeGreaterThan(TUNING.topSpeed * 0.8);
    expect(kartOf(world).speed).toBeLessThan(TUNING.topSpeed * 1.08);
  });

  test('煞停後持續煞車會倒車', () => {
    const world = makeSolo();
    run(world, 1.5, { throttle: 1 });
    run(world, 3, { brake: 1 });
    expect(kartOf(world).speed).toBeLessThan(-3);
  });

  test('草地減速，但加速中不受影響', () => {
    const slow = makeSolo();
    const fast = makeSolo();
    for (const world of [slow, fast]) {
      const kart = kartOf(world);
      const p = { x: 0, y: 0, z: 0 };
      world.track.main.pointAt(20, world.track.main.hw[10] + 2, p);
      kart.place(p.x, p.y, p.z, world.track.main.yawAt(20));
      kart.speed = 28;
    }
    applyBoost(kartOf(fast), 'item', 2, fast);
    run(slow, 0.8, { throttle: 1 });
    run(fast, 0.8, { throttle: 1 });
    expect(kartOf(slow).speed).toBeLessThan(22);
    expect(kartOf(fast).speed).toBeGreaterThan(33);
  });
});

describe('甩尾', () => {
  test('按住甩尾並轉向會集氣，放開得到加速', () => {
    const world = makeSolo();
    const tiers = record(world, 'driftTier');
    const boosts = record(world, 'boost');
    run(world, 2, { throttle: 1 });
    run(world, 1.15, { throttle: 1, drift: true, steer: 0.4 });
    expect(kartOf(world).driftDir).toBe(1);
    expect(tiers.length).toBeGreaterThanOrEqual(1);
    run(world, 0.1, { throttle: 1 });
    expect(boosts.some((b) => b.kind === 'drift')).toBe(true);
    expect(kartOf(world).driftDir).toBe(0);
  });

  test('右轉讓車輛往右側偏移', () => {
    const world = makeSolo();
    run(world, 1.5, { throttle: 1 });
    const before = kartOf(world).cursor.lateral;
    run(world, 0.6, { throttle: 1, steer: 1 });
    expect(kartOf(world).cursor.lateral).toBeGreaterThan(before + 0.5);
  });

  test('甩尾中反打方向會很快修正路線，甚至能稍微往外側開', () => {
    const turnAfter = (seconds: number): number => {
      const world = makeSolo();
      run(world, 2, { throttle: 1 });
      run(world, 0.6, { throttle: 1, drift: true, steer: 1 });
      run(world, seconds, { throttle: 1, drift: true, steer: -1 });
      const before = kartOf(world).moveYaw;
      run(world, 1 / 60, { throttle: 1, drift: true, steer: -1 });
      expect(kartOf(world).driftDir).toBe(1);
      return -wrapAngle(kartOf(world).moveYaw - before) * 60;
    };
    expect(turnAfter(0.25)).toBeLessThan(0.7);
    expect(turnAfter(0.6)).toBeLessThan(0);
  });

  test('小幅反打修正路線照常集氣，反打到幾乎直行就不再集氣', () => {
    const chargeIn = (steer: number): number => {
      const world = makeSolo();
      run(world, 2, { throttle: 1 });
      run(world, 0.5, { throttle: 1, drift: true, steer: 1 });
      const before = kartOf(world).driftCharge;
      run(world, 0.5, { throttle: 1, drift: true, steer });
      expect(kartOf(world).driftDir).toBe(1);
      return kartOf(world).driftCharge - before;
    };
    expect(chargeIn(-0.4)).toBeCloseTo(chargeIn(0));
    expect(chargeIn(driftSteerFor(0))).toBeCloseTo(0);
    expect(chargeIn(-1)).toBe(0);
  });

  test('電腦車手換算的方向盤與實際甩尾轉向一致', () => {
    [-1, -0.4, 0, 0.6, 1].forEach((inward) => expect(driftSteerFor(driftTurnRate(inward))).toBeCloseTo(inward));
  });

  test('低速無法進入甩尾', () => {
    const world = makeSolo();
    run(world, 0.6, { drift: true, steer: 1 });
    expect(kartOf(world).driftDir).toBe(0);
  });
});

describe('起跑', () => {
  const start = (holdBefore: number) => {
    const world = makeWorld({ grid: [CHARACTERS[1]], playerIndex: 0, mode: 'timeTrial' });
    const boosts = record(world, 'boost');
    const stalls = record(world, 'stall');
    run(world, 3.6 - holdBefore, {});
    run(world, holdBefore + 0.1, { throttle: 1 });
    return { boosts: boosts.filter((b) => b.kind === 'start').length, stalls: stalls.length };
  };
  test('時機正確得到起跑加速', () => expect(start(0.7)).toEqual({ boosts: 1, stalls: 0 }));
  test('太早踩油門會熄火', () => expect(start(2.5)).toEqual({ boosts: 0, stalls: 1 }));
});

describe('受擊與掉落', () => {
  test('被擊中會打滑、掉金幣並短暫無敵', () => {
    const world = makeSolo();
    const kart = kartOf(world);
    kart.coins = 5;
    expect(hitKart(kart, -1, 'slime', world)).toBe(true);
    expect(kart.spinTime).toBeGreaterThan(0);
    expect(kart.coins).toBe(5 - TUNING.coinsLostOnHit);
    expect(hitKart(kart, -1, 'slime', world)).toBe(false);
  });

  test('護盾抵擋一次攻擊', () => {
    const world = makeSolo();
    const kart = kartOf(world);
    kart.shield = 5;
    expect(hitKart(kart, -1, 'disc', world)).toBe(false);
    expect(kart.shield).toBe(0);
    expect(kart.spinTime).toBe(0);
  });

  test('從斷橋掉落後在缺口之後重生', () => {
    const world = makeSolo(NEON_SKYWAY);
    const kart = kartOf(world);
    const { main } = world.track;
    const falls = record(world, 'fall');
    const respawns = record(world, 'respawn');
    const gapStart = main.distanceAt(10.62);
    const p = { x: 0, y: 0, z: 0 };
    main.pointAt(gapStart + 3, 0, p);
    kart.place(p.x, p.y, p.z, main.yawAt(gapStart));
    kart.cursor.index = main.indexAt(gapStart + 3);
    kart.progress = gapStart + 3;
    run(world, 4, {});
    expect(falls).toHaveLength(1);
    expect(respawns).toHaveLength(1);
    expect(kart.cursor.mainS).toBeGreaterThan(main.distanceAt(10.88));
    expect(kart.grounded).toBe(true);
  });

  test('冰面側滑比一般路面明顯', () => {
    const slip = (at: number): number => {
      const world = makeSolo(AURORA_PEAK);
      const kart = kartOf(world);
      const { main } = world.track;
      const s = main.distanceAt(at);
      const p = { x: 0, y: 0, z: 0 };
      main.pointAt(s, 0, p);
      kart.place(p.x, p.y, p.z, main.yawAt(s));
      kart.cursor.index = main.indexAt(s);
      kart.speed = 28;
      run(world, 0.4, { throttle: 1, steer: 1 });
      return Math.abs(kart.yaw - kart.moveYaw);
    };
    expect(slip(7.2)).toBeGreaterThan(slip(0.2) * 1.8);
  });
});
