import { expect, test } from 'vitest';
import { createRelief, RELIEF_SIZE, type ReliefKind } from '../src/render/relief';

const KINDS: readonly ReliefKind[] = ['grain', 'fur', 'weave', 'pebble', 'rock', 'fibre'];

/** 相鄰像素的平均落差；at 指定只看某一行或某一列。 */
const meanStep = (height: Float32Array, dx: number, dy: number, at: number | null = null): number => {
  let sum = 0;
  let count = 0;
  for (let y = 0; y < RELIEF_SIZE; y++) {
    for (let x = 0; x < RELIEF_SIZE; x++) {
      if (at !== null && (dx ? x : y) !== at) continue;
      const next = ((y + dy) % RELIEF_SIZE) * RELIEF_SIZE + ((x + dx) % RELIEF_SIZE);
      sum += Math.abs(height[next] - height[y * RELIEF_SIZE + x]);
      count++;
    }
  }
  return sum / count;
};

test.each(KINDS)('%s 的高度有效、平均為中間值且有明顯起伏', (kind) => {
  const height = createRelief(kind);
  const mean = height.reduce((s, v) => s + v, 0) / height.length;
  expect(height.every((v) => v >= 0 && v <= 1)).toBe(true);
  expect(mean).toBeCloseTo(0.5, 2);
  expect(Math.sqrt(height.reduce((s, v) => s + (v - mean) ** 2, 0) / height.length)).toBeGreaterThan(0.05);
});

test.each(KINDS)('%s 重複排列時看不出接縫', (kind) => {
  const height = createRelief(kind);
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const inside = Array.from({ length: RELIEF_SIZE - 1 }, (_, at) => meanStep(height, dx, dy, at));
    expect(meanStep(height, dx, dy, RELIEF_SIZE - 1)).toBeLessThan(Math.max(...inside) * 1.15);
  }
});

test('毛流與纖維沿單一方向延伸', () => {
  for (const kind of ['fur', 'fibre'] as const) {
    const height = createRelief(kind);
    expect(meanStep(height, 1, 0)).toBeGreaterThan(meanStep(height, 0, 1) * 1.5);
  }
});
