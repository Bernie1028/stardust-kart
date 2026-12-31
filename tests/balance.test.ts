import { describe, expect, test } from 'vitest';
import { measureCoinValue, measureHitCost, measureRaces, measureTurn } from './measure';

/** 24 場完整比賽；與其他測試同時執行時會慢上一倍。 */
const LONG_TIMEOUT = 150_000;

describe('手感與平衡門檻', () => {
  test('轉向 0.3 秒內到位', () => expect(measureTurn(false).response).toBeLessThanOrEqual(0.3));
  test('加速時的迴轉半徑最多比平時大兩成', () => expect(measureTurn(true).radius).toBeLessThan(measureTurn(false).radius * 1.2));
  test('被擊中有代價，但不到 1.6 秒', () => {
    const cost = measureHitCost();
    expect(cost).toBeGreaterThan(0.8);
    expect(cost).toBeLessThan(1.6);
  });
  test('彗星平均追過 1 到 2.3 名，金幣留得住', () => {
    const { cometGain, coinsHeld } = measureRaces([1, 2, 3, 4, 5, 6]);
    expect(cometGain).toBeGreaterThan(1);
    expect(cometGain).toBeLessThan(2.3);
    expect(coinsHeld).toBeGreaterThan(2.5);
  }, LONG_TIMEOUT);
});

/** 完整數據：BALANCE=1 npx vitest run tests/balance.test.ts --disable-console-intercept */
test.runIf(process.env.BALANCE)('手感與平衡量測', () => {
  const { gaps, ...races } = measureRaces([1, 2, 3, 4, 5, 6, 7, 8]);
  const at = (q: number): number => Math.round(gaps[Math.floor(gaps.length * q)]);
  console.log(JSON.stringify({ normal: measureTurn(false), boost: measureTurn(true), hitCost: measureHitCost(), coinValue: measureCoinValue(), ...races, gap10_50_90: [at(0.1), at(0.5), at(0.9)] }, (_k, v: unknown) => (typeof v === 'number' ? +v.toFixed(3) : v), 1));
});
