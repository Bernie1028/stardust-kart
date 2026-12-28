import { clamp } from '../../core/math';
import type { Ribbon } from './Ribbon';

const ITERATIONS = 400;
const EDGE_MARGIN = 2.4;
const REACH = 5;

/**
 * 以鬆弛法求近似最小曲率走線：把每個點反覆拉向前後鄰點的中點，
 * 限制在路面內，結果自然形成「外、內、外」的過彎路線。
 */
export const computeRacingLine = (ribbon: Ribbon): Float32Array => {
  const n = ribbon.count;
  const line = new Float32Array(n);
  const x = (i: number): number => ribbon.px[i] - ribbon.tz[i] * line[i];
  const z = (i: number): number => ribbon.pz[i] + ribbon.tx[i] * line[i];
  for (let iteration = 0; iteration < ITERATIONS; iteration++) {
    for (let i = 0; i < n; i++) {
      if (!ribbon.closed && (i < REACH || i >= n - REACH)) continue;
      const a = ribbon.wrapIndex(i - REACH);
      const b = ribbon.wrapIndex(i + REACH);
      const mx = (x(a) + x(b)) / 2 - ribbon.px[i];
      const mz = (z(a) + z(b)) / 2 - ribbon.pz[i];
      const wanted = -mx * ribbon.tz[i] + mz * ribbon.tx[i];
      const limit = Math.max(0, ribbon.hw[i] - EDGE_MARGIN);
      line[i] = clamp(line[i] + (wanted - line[i]) * 0.5, -limit, limit);
    }
  }
  return line;
};
