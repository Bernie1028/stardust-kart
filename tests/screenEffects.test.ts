import { expect, test } from 'vitest';
import { BLUR_BY_BOOST, CRUISE_BLUR_LIMIT, speedBlur } from '../src/render/fx/speedBlur';
import { FADED_OPACITY, occlusionOpacity } from '../src/render/kart/occlusion';
import { TUNING } from '../src/sim/kart/tuning';

const CAMERA = { x: 0, z: 0 };
const PLAYER = { x: 0, z: 6 };
const opacityAt = (x: number, z: number): number => occlusionOpacity(CAMERA, PLAYER, { x, z });

test('擋在鏡頭與玩家之間的車會淡出', () => {
  expect(opacityAt(0, 3)).toBeCloseTo(FADED_OPACITY);
  expect(opacityAt(0.5, 2)).toBeCloseTo(FADED_OPACITY);
});

test('貼近鏡頭的車即使偏向一側也會淡出', () => {
  expect(opacityAt(1.4, 1)).toBeLessThan(0.5);
});

test('前方、並排與鏡頭後方的車維持完整顯示', () => {
  expect(opacityAt(0, 12)).toBe(1);
  expect(opacityAt(2.2, 6)).toBe(1);
  expect(opacityAt(4, 3)).toBe(1);
  expect(opacityAt(0, -5)).toBe(1);
});

test('淡出程度連續變化，不會突然跳動', () => {
  for (const x of [0, 0.8, 1.6, 2.4]) {
    for (let z = -4; z < 8; z += 0.1) expect(Math.abs(opacityAt(x, z + 0.1) - opacityAt(x, z))).toBeLessThan(0.16);
  }
});

test('鏡頭與玩家重疊時不會產生無效值', () => {
  expect(occlusionOpacity(CAMERA, CAMERA, { x: 1, z: 1 })).toBe(1);
});

test('速度模糊依加速種類分強弱：尾流最弱、甩尾居中、道具最強', () => {
  expect(BLUR_BY_BOOST.draft).toBeLessThan(BLUR_BY_BOOST.drift);
  expect(BLUR_BY_BOOST.drift).toBeLessThan(BLUR_BY_BOOST.item);
  expect(Math.max(...Object.values(BLUR_BY_BOOST))).toBeLessThanOrEqual(1);
});

test('一般行駛幾乎沒有模糊，且永遠比任何加速弱', () => {
  expect(speedBlur(null, TUNING.topSpeed * 0.9)).toBe(0);
  expect(speedBlur(null, TUNING.topSpeed * 3)).toBe(CRUISE_BLUR_LIMIT);
  expect(CRUISE_BLUR_LIMIT).toBeLessThan(BLUR_BY_BOOST.draft);
  expect(speedBlur('item', 0)).toBe(BLUR_BY_BOOST.item);
});
