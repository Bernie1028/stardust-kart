import type { ControlPoint } from '../../data/types';

/** 樣條取樣點；param 為控制點編號（可帶小數）。 */
export interface SplinePoint {
  x: number;
  y: number;
  z: number;
  param: number;
}

const SUBDIVISIONS = 32;
const CENTRIPETAL = 0.5;

const knot = (a: ControlPoint, b: ControlPoint): number =>
  Math.max(1e-4, Math.pow(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), CENTRIPETAL));

type Axis = 'x' | 'y' | 'z';

/** 向心 Catmull-Rom（Barry-Goldman 演算法）：控制點間距不均也不會打結或過衝。 */
const interpolate = (p: readonly ControlPoint[], axis: Axis, t: readonly number[], v: number): number => {
  const mix = (a: number, b: number, ta: number, tb: number): number => (a * (tb - v) + b * (v - ta)) / (tb - ta);
  const a1 = mix(p[0][axis], p[1][axis], t[0], t[1]);
  const a2 = mix(p[1][axis], p[2][axis], t[1], t[2]);
  const a3 = mix(p[2][axis], p[3][axis], t[2], t[3]);
  const b1 = mix(a1, a2, t[0], t[2]);
  const b2 = mix(a2, a3, t[1], t[3]);
  return mix(b1, b2, t[1], t[2]);
};

const mirrored = (edge: ControlPoint, inner: ControlPoint): ControlPoint => ({
  x: edge.x * 2 - inner.x,
  y: edge.y * 2 - inner.y,
  z: edge.z * 2 - inner.z,
});

/** 開放曲線兩端之外的參考點，決定起點與終點的方向。 */
export interface SplineEnds {
  readonly before: ControlPoint;
  readonly after: ControlPoint;
}

export const sampleSpline = (points: readonly ControlPoint[], closed: boolean, ends?: SplineEnds): SplinePoint[] => {
  const n = points.length;
  const at = (i: number): ControlPoint => {
    if (closed) return points[(i + n) % n];
    if (i < 0) return ends?.before ?? mirrored(points[0], points[1]);
    if (i >= n) return ends?.after ?? mirrored(points[n - 1], points[n - 2]);
    return points[i];
  };
  const segments = closed ? n : n - 1;
  const out: SplinePoint[] = [];
  for (let i = 0; i < segments; i++) {
    const p = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const t = [0];
    for (let k = 0; k < 3; k++) t.push(t[k] + knot(p[k], p[k + 1]));
    for (let j = 0; j < SUBDIVISIONS; j++) {
      const f = j / SUBDIVISIONS;
      const v = t[1] + (t[2] - t[1]) * f;
      out.push({ x: interpolate(p, 'x', t, v), y: interpolate(p, 'y', t, v), z: interpolate(p, 'z', t, v), param: i + f });
    }
  }
  const last = closed ? points[0] : points[n - 1];
  out.push({ x: last.x, y: last.y, z: last.z, param: segments });
  return out;
};
