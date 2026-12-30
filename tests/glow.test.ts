import { Color } from 'three';
import { expect, test } from 'vitest';
import { glowing, luminance, NEON } from '../src/render/glow';

test.each(['#33e6ff', '#ff3fb4', '#9b5bff', '#ffc23e', '#ff3b30'])('%s 補足亮度後與其他色相一樣亮，且能產生泛光', (hex) => {
  expect(luminance(glowing(hex, NEON.barrier))).toBeCloseTo(NEON.barrier, 5);
  expect(NEON.barrier).toBeGreaterThan(1);
});

test('補足亮度不改變色相，也不修改傳入的顏色', () => {
  const source = new Color('#ff3fb4');
  const result = glowing(source, 1.2);
  expect(source.getHexString()).toBe('ff3fb4');
  expect(result.r / result.b).toBeCloseTo(source.r / source.b, 5);
});

test('純黑不會產生無限大的亮度', () => {
  expect(glowing('#000000', 1).toArray()).toEqual([0, 0, 0]);
});
