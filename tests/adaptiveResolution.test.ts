import { expect, test } from 'vitest';
import { AdaptiveResolution } from '../src/render/AdaptiveResolution';

/** frameTime 依目前倍率回傳影格時間，模擬不同的瓶頸。 */
const simulate = (resolution: AdaptiveResolution, seconds: number, frameTime: (scale: number) => number): number => {
  let changes = 0;
  for (let t = 0; t < seconds;) {
    const dt = frameTime(resolution.scale);
    t += dt;
    if (resolution.update(dt)) changes++;
  }
  return changes;
};

test.each([30, 40, 50, 60, 120])('更新率固定為 %i 時維持完整解析度', (hz) => {
  const resolution = new AdaptiveResolution();
  simulate(resolution, 20, () => 1 / hz);
  expect(resolution.scale).toBe(1);
  // 判定無效後不再反覆嘗試
  expect(simulate(resolution, 60, () => 1 / hz)).toBe(0);
});

test('繪圖效能不足時降低解析度，直到夠快為止', () => {
  const resolution = new AdaptiveResolution();
  simulate(resolution, 40, (scale) => Math.max(1 / 60, 0.026 * scale * scale));
  expect(resolution.scale).toBeLessThan(0.95);
  expect(resolution.scale).toBeGreaterThanOrEqual(0.6);
});

test('負載過後會回升，50Hz 螢幕也一樣', () => {
  for (const hz of [50, 60]) {
    const resolution = new AdaptiveResolution();
    simulate(resolution, 5, () => 1 / hz);
    simulate(resolution, 20, (scale) => Math.max(1 / hz, 0.034 * scale * scale));
    expect(resolution.scale).toBeLessThan(1);
    // 負載期間調高失敗過，需等冷卻約一分鐘後才會再次調高
    simulate(resolution, 100, () => 1 / hz);
    expect(resolution.scale).toBe(1);
  }
});

test('更新率受限後若真的變得更慢，仍會再次嘗試', () => {
  const resolution = new AdaptiveResolution();
  simulate(resolution, 20, () => 1 / 30);
  simulate(resolution, 20, (scale) => Math.max(1 / 30, 0.06 * scale * scale));
  expect(resolution.scale).toBeLessThan(1);
});

test('長時間停頓不影響判斷，重設後回到完整解析度', () => {
  const resolution = new AdaptiveResolution();
  expect(resolution.update(3)).toBe(false);
  simulate(resolution, 20, (scale) => 0.05 * scale * scale);
  expect(resolution.scale).toBeLessThan(1);
  resolution.reset();
  expect(resolution.scale).toBe(1);
});

test('螢幕同步使影格時間一次跳一級時，仍會降到能達成 60fps', () => {
  const resolution = new AdaptiveResolution();
  const synced = (scale: number): number => Math.ceil(0.03 * scale * scale * 60) / 60;
  simulate(resolution, 30, synced);
  expect(resolution.scale).toBeLessThan(1);
  expect(synced(resolution.scale)).toBeCloseTo(1 / 60);
  // 找到合適的倍率後，不會來回切換
  expect(simulate(resolution, 40, synced)).toBeLessThanOrEqual(2);
});

test('30fps 限制解除後，真正的繪圖負載仍會觸發降級', () => {
  const direct = new AdaptiveResolution();
  simulate(direct, 20, () => 1 / 30);
  simulate(direct, 20, (scale) => 0.038 * scale * scale);
  expect(direct.scale).toBeLessThan(1);
  const viaFast = new AdaptiveResolution();
  simulate(viaFast, 20, () => 1 / 30);
  simulate(viaFast, 10, () => 1 / 60);
  simulate(viaFast, 20, (scale) => 0.03 * scale * scale);
  expect(viaFast.scale).toBeLessThan(1);
});
