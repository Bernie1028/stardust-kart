import { describe, expect, test } from 'vitest';
import { GEAR_DEPTH } from '../src/sim/race/gearGate';
import { fitRadius, layoutTrain, meshedAngle, PITCH, teethOf, toothProfile } from '../src/render/scenery/gears';
import { FLOOR_TRAIN, GATE_TRAIN, WALL_TRAINS } from '../src/render/scenery/gearTrains';

const TAU = Math.PI * 2;
const wrap = (v: number): number => v - Math.floor(v);

describe('齒輪咬合', () => {
  test.each([9, 19, 27.3, 34, 40])('半徑約 %d 時，節距與其他齒輪完全相同', (radius) => {
    expect((TAU * fitRadius(radius)) / teethOf(radius)).toBeCloseTo(PITCH, 9);
  });

  test('接觸點永遠是齒對齒槽', () => {
    for (const [a, b, bearing] of [[34, 19, 0.7], [19, 27, 2.4], [40, 9, -0.4]] as const) {
      for (let angle = 0; angle < 3; angle += 0.137) {
        const driven = meshedAngle(a, b, bearing, angle);
        const own = wrap(((bearing - angle) * teethOf(a)) / TAU);
        const other = wrap(((bearing + Math.PI - driven) * teethOf(b)) / TAU);
        // 齒中心的相位為 0；一方是齒時另一方必須是齒槽
        expect(wrap(own + other)).toBeCloseTo(0.5, 6);
      }
    }
  });

  test('相鄰齒輪反向轉動，節圓上的線速度相同', () => {
    const [a, b] = [fitRadius(34), fitRadius(19)];
    const rate = (meshedAngle(a, b, 1, 0.01) - meshedAngle(a, b, 1, 0)) / 0.01;
    expect(rate).toBeLessThan(0);
    expect(-rate * b).toBeCloseTo(a, 6);
  });

  test('齒比齒槽窄，齒尖不會碰到對方的齒根', () => {
    const { width, tip, root } = toothProfile;
    expect(width).toBeLessThan(0.5);
    expect(width).toBeGreaterThan(0.38);
    expect(root).toBeGreaterThan(tip);
  });
});

test.each([['地面', [FLOOR_TRAIN]], ['牆面', WALL_TRAINS], ['阻斷齒輪', [GATE_TRAIN]]] as const)('%s齒輪組：相鄰的剛好接觸，其餘不重疊', (_name, trains) => {
  for (const { radii, bearings } of trains) {
    const gears = layoutTrain(radii, bearings);
    gears.forEach((a, i) => gears.slice(i + 1).forEach((b, k) => {
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (k === 0) expect(distance).toBeCloseTo(a.radius + b.radius, 9);
      else expect(distance).toBeGreaterThan(a.radius + b.radius + 2);
    }));
  }
});

test('帶動阻斷齒輪的小齒輪在路面下方，不擋車', () => {
  const [gate, pinion] = layoutTrain(GATE_TRAIN.radii, GATE_TRAIN.bearings);
  expect(gate.radius).toBeGreaterThan(GEAR_DEPTH);
  expect(pinion.y + pinion.radius).toBeLessThan(GEAR_DEPTH - 3);
});
