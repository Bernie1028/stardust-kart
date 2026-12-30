import { describe, expect, test, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { FixedLoop } from '../src/core/FixedLoop';
import { damp, dampAngle, inverseLerp, lerpAngle, loopDelta, mod, smoothstep, wrapAngle } from '../src/core/math';
import { fbm } from '../src/core/noise';
import { Rng } from '../src/core/Rng';

describe('math', () => {
  test('角度正規化與內插走最短路徑', () => {
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(Math.PI);
    expect(lerpAngle(3, -3, 0.5)).toBeCloseTo(Math.PI, 1);
    expect(Math.abs(wrapAngle(dampAngle(3, -3, 100, 1) + 3))).toBeLessThan(0.01);
  });
  test('環狀距離與取餘數', () => {
    expect(loopDelta(95, 5, 100)).toBe(10);
    expect(loopDelta(5, 95, 100)).toBe(-10);
    expect(mod(-1, 5)).toBe(4);
  });
  test('damp 與影格率無關', () => {
    const oneStep = damp(0, 1, 3, 0.1);
    expect(damp(damp(0, 1, 3, 0.05), 1, 3, 0.05)).toBeCloseTo(oneStep);
  });
  test('smoothstep 與 inverseLerp 邊界', () => {
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(inverseLerp(2, 2, 5)).toBe(0);
  });
});

describe('Rng', () => {
  test('相同種子可重現', () => {
    const a = new Rng(5);
    const b = new Rng(5);
    expect([a.next(), a.int(9), a.range(1, 2)]).toEqual([b.next(), b.int(9), b.range(1, 2)]);
  });
  test('權重為 0 不會被抽中，錯誤輸入會拋出', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 100; i++) expect(rng.weighted([['a', 0], ['b', 1]])).toBe('b');
    expect(() => rng.weighted([['a', 0]])).toThrow();
    expect(() => rng.pick([])).toThrow();
  });
  test('洗牌保留所有元素且不改動原陣列', () => {
    const source = [1, 2, 3, 4];
    expect([...new Rng(2).shuffled(source)].sort()).toEqual(source);
    expect(source).toEqual([1, 2, 3, 4]);
  });
});

test('fbm 輸出落在 0 到 1', () => {
  for (let i = 0; i < 100; i++) {
    const v = fbm(i * 0.37, i * -0.21);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(1);
  }
});

test('EventBus 可訂閱、取消與清空', () => {
  const bus = new EventBus<{ type: 'a'; n: number } | { type: 'b' }>();
  const handler = vi.fn();
  const off = bus.on('a', handler);
  bus.emit({ type: 'a', n: 1 });
  bus.emit({ type: 'b' });
  off();
  bus.emit({ type: 'a', n: 2 });
  expect(handler).toHaveBeenCalledTimes(1);
  bus.on('b', handler);
  bus.clear();
  bus.emit({ type: 'b' });
  expect(handler).toHaveBeenCalledTimes(1);
});

test('FixedLoop 固定步長且限制單次補幀量', () => {
  const step = vi.fn();
  const render = vi.fn();
  const loop = new FixedLoop({ step, render, onError: vi.fn() });
  loop.advance(0.05);
  expect(step.mock.calls.length).toBe(3);
  loop.advance(10);
  expect(step.mock.calls.length).toBeLessThanOrEqual(9);
  expect(render).toHaveBeenCalledTimes(2);
});

test('更新發生例外時停止迴圈並回報一次', () => {
  const frames: FrameRequestCallback[] = [];
  const cancel = vi.fn();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal('cancelAnimationFrame', cancel);
  const failure = new Error('壞掉了');
  const onError = vi.fn();
  const loop = new FixedLoop({ step: () => { throw failure; }, render: vi.fn(), onError });
  loop.start();
  cancel.mockClear();
  frames[0](performance.now() + 50);
  expect(onError).toHaveBeenCalledExactlyOnceWith(failure);
  // 取消的是出錯那一幀已排入的下一次更新
  expect(cancel).toHaveBeenCalledExactlyOnceWith(2);
  vi.unstubAllGlobals();
});
