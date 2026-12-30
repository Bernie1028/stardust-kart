import { describe, expect, test, vi } from 'vitest';
import { Haptics } from '../src/app/Haptics';
import { InputMode } from '../src/app/InputMode';
import { Spring } from '../src/core/Spring';
import { bumpPush, ImpactSway, MAX_ROLL, massFactor, toLocal, wallPush } from '../src/render/kart/ImpactSway';
import { ImpactFilter, onImpact } from '../src/sim/impacts';
import { makeSolo, makeWorld, record, run } from './helpers';

const DT = 1 / 60;

describe('防止重複觸發', () => {
  /** 每個模擬步都接觸一次，回傳被放行的次數。 */
  const touch = (filter: ImpactFilter, from: number, steps: number, intensity: number): number =>
    Array.from({ length: steps }, (_, i) => filter.accept('0-1', intensity, from + i * DT)).filter(Boolean).length;

  test('連續摩擦只觸發一次，分開後再碰才重新觸發', () => {
    const filter = new ImpactFilter();
    expect(touch(filter, 0, 120, 0.3)).toBe(1);
    expect(touch(filter, 2.5, 60, 0.3)).toBe(1);
  });

  test('摩擦中突然變重會再觸發，不同車輛互不影響', () => {
    const filter = new ImpactFilter();
    filter.accept('0-1', 0.2, 0);
    expect(filter.accept('0-1', 0.4, DT)).toBe(false);
    expect(filter.accept('0-1', 0.8, DT * 2)).toBe(true);
    expect(filter.accept('0-2', 0.2, DT * 2)).toBe(true);
  });

  test('從輕擦變成有感的撞擊時會放行，手把才會震動', () => {
    const filter = new ImpactFilter();
    filter.accept('wall-0', 0.15, 0);
    expect(filter.accept('wall-0', 0.35, DT)).toBe(true);
    expect(filter.accept('wall-0', 0.36, DT * 2)).toBe(false);
  });

  test('實際比賽中明顯減少，但每次重撞的開頭都保留', () => {
    const world = makeWorld();
    const raw = record(world, 'bump');
    const kept: number[] = [];
    onImpact(world, (e) => { if (e.type === 'bump') kept.push(e.intensity); });
    run(world, 40, {});
    expect(kept.length).toBeLessThan(raw.length * 0.7);
    expect(Math.max(...kept)).toBeGreaterThan(Math.max(...raw.map((e) => e.intensity)) - 0.25);
  });

  test('手把持續貼牆時只震動一次', () => {
    const world = makeSolo();
    const mode = new InputMode();
    mode.report('gamepad');
    const haptics = new Haptics(mode, () => null);
    const play = vi.spyOn(haptics, 'play');
    haptics.bind(world, world.player!.id);
    for (let i = 0; i < 5; i++) world.events.emit({ type: 'wallHit', kart: world.player!.id, intensity: 0.5 });
    expect(play).toHaveBeenCalledTimes(1);
  });
});

test('彈簧的結果與畫面更新率無關，並會回到原位', () => {
  const at = (fps: number, seconds: number): number => {
    const spring = new Spring(22, 0.35);
    spring.kick(1);
    for (let i = 0; i < Math.round(seconds * fps); i++) spring.step(1 / fps);
    return spring.value;
  };
  expect(at(30, 0.1)).toBeCloseTo(at(150, 0.1), 6);
  expect(Math.abs(at(60, 0.8))).toBeLessThan(0.02);
  const spring = new Spring(22, 0.35);
  spring.kick(1);
  const peak = Math.max(...Array.from({ length: 400 }, () => { spring.step(0.001); return spring.value; }));
  expect(peak).toBeCloseTo(1, 2);
});

describe('受力方向', () => {
  test('互撞時兩車被推往相反方向', () => {
    const push = bumpPush({ x: 0, z: 0 }, { x: 2, z: 0 });
    expect(push).toEqual({ x: 1, z: 0 });
    expect(bumpPush({ x: 0, z: 0 }, { x: 0, z: 0 })).toEqual({ x: 0, z: 0 });
  });

  test('換算成車身座標：+x 為左側，+z 為前方', () => {
    expect(toLocal({ x: 1, z: 0 }, 0)).toEqual({ x: 1, z: 0 });
    const facingX = toLocal({ x: 1, z: 0 }, Math.PI / 2);
    expect(facingX.x).toBeCloseTo(0);
    expect(facingX.z).toBeCloseTo(1);
  });

  test('撞牆時推回賽道內側', () => {
    const world = makeSolo();
    const kart = world.player!;
    const { ribbon } = kart.cursor;
    for (const lateral of [-3, 3]) {
      kart.cursor.lateral = lateral;
      const push = wallPush(kart);
      const inward = { x: 0, y: 0, z: 0 };
      const edge = { x: 0, y: 0, z: 0 };
      ribbon.pointAt(kart.cursor.s, 0, inward);
      ribbon.pointAt(kart.cursor.s, lateral, edge);
      expect(push.x * (inward.x - edge.x) + push.z * (inward.z - edge.z)).toBeGreaterThan(0);
    }
  });

  test('輕車被重車撞時晃得較大，幅度有上下限', () => {
    expect(massFactor(0.66, 1.34)).toBeGreaterThan(massFactor(1.34, 0.66));
    expect(massFactor(0.01, 100)).toBeLessThanOrEqual(1.25);
    expect(massFactor(100, 0.01)).toBeGreaterThanOrEqual(0.75);
  });
});

describe('車身晃動', () => {
  const sample = (sway: ImpactSway, seconds: number, active = true): number[] =>
    Array.from({ length: Math.round(seconds / DT) }, () => { sway.update(DT, active); return sway.roll; });
  const peakOf = (values: number[]): number => Math.max(...values.map(Math.abs));

  test('往受力方向傾斜，越重越明顯，半秒多就回穩', () => {
    const light = new ImpactSway();
    const heavy = new ImpactSway();
    light.hit({ x: 1, z: 0 }, 0.2);
    heavy.hit({ x: 1, z: 0 }, 1);
    const lightRoll = sample(light, 0.7);
    const heavyRoll = sample(heavy, 0.7);
    expect(heavyRoll[2]).toBeLessThan(0);
    expect(peakOf(heavyRoll)).toBeGreaterThan(peakOf(lightRoll) * 2);
    expect(Math.abs(heavyRoll.at(-1)!)).toBeLessThan(MAX_ROLL * 0.05);
  });

  test('正面撞牆車頭下壓，被追撞車頭上揚，都不左右傾', () => {
    const front = new ImpactSway();
    const rear = new ImpactSway();
    front.hit({ x: 0, z: -1 }, 1);
    rear.hit({ x: 0, z: 1 }, 1);
    front.update(0.05, true);
    rear.update(0.05, true);
    expect(front.pitch).toBeGreaterThan(0);
    expect(rear.pitch).toBeLessThan(0);
    expect(front.roll).toBeCloseTo(0);
  });

  test('連續重撞不會越晃越大', () => {
    const sway = new ImpactSway();
    const rolls = Array.from({ length: 60 }, (_, i) => {
      sway.hit({ x: i % 2 ? 1 : -1, z: 0 }, 1);
      sway.update(DT, true);
      return sway.roll;
    });
    expect(peakOf(rolls)).toBeLessThanOrEqual(MAX_ROLL);
  });

  test('打滑、特技與重生時不疊加晃動', () => {
    const sway = new ImpactSway();
    sway.hit({ x: 1, z: 0 }, 1);
    expect(Math.abs(sample(sway, 0.2, false).at(-1)!)).toBeLessThan(MAX_ROLL * 0.1);
  });

  test('減少動態效果時幅度大幅降低', () => {
    const calm = new ImpactSway(0.3);
    const normal = new ImpactSway();
    calm.hit({ x: 1, z: 0 }, 1);
    normal.hit({ x: 1, z: 0 }, 1);
    expect(peakOf(sample(calm, 0.3))).toBeCloseTo(peakOf(sample(normal, 0.3)) * 0.3, 3);
  });
});
