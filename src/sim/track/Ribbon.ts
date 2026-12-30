import { clamp, lerp, mod, smoothstep, wrapAngle } from '../../core/math';
import type { ControlPoint, EdgeKind, SurfaceKind } from '../../data/types';
import { computeRacingLine } from './racingLine';
import { sampleSpline, type SplineEnds } from './spline';

export interface RibbonOptions {
  readonly id: number;
  readonly closed: boolean;
  readonly hw: number;
  readonly shoulder: number;
  readonly bank: number;
  readonly surface: SurfaceKind;
  readonly ends?: SplineEnds;
}

/** 點投影到 Ribbon 的結果。重複使用同一物件以避免配置記憶體。 */
export interface Projection {
  index: number;
  /** index 與 index+1 之間的比例。 */
  u: number;
  s: number;
  /** 橫向偏移，右側為正。 */
  lateral: number;
  distSq: number;
}

export const SAMPLE_STEP = 2;
const MAX_BANK_SLOPE = 0.2;
const CURVATURE_WINDOW = 4;

/**
 * 一條帶狀路面（主線或岔路），以等距取樣點儲存。
 * 座標慣例：y 向上，前進方向 (sin yaw, cos yaw)，右方為 (-cos yaw, sin yaw)。
 */
export class Ribbon {
  readonly id: number;
  readonly closed: boolean;
  readonly shoulder: number;
  readonly surface: SurfaceKind;
  readonly count: number;
  readonly length: number;
  readonly step: number;
  readonly px: Float32Array;
  readonly py: Float32Array;
  readonly pz: Float32Array;
  readonly tx: Float32Array;
  readonly tz: Float32Array;
  /** 路面半寬。 */
  readonly hw: Float32Array;
  /** 橫向坡度：每往右 1 公尺的高度變化。 */
  readonly bank: Float32Array;
  /** 曲率，右彎為正。 */
  readonly curvature: Float32Array;
  readonly leftOpen: Uint8Array;
  readonly rightOpen: Uint8Array;
  readonly bridge: Uint8Array;
  /** 最佳走線的橫向偏移。 */
  readonly racingLine: Float32Array;
  private readonly controlS: Float32Array;

  constructor(points: readonly ControlPoint[], options: RibbonOptions) {
    this.id = options.id;
    this.closed = options.closed;
    this.shoulder = options.shoulder;
    this.surface = options.surface;

    const fine = sampleSpline(points, options.closed, options.ends);
    const cumulative = new Float64Array(fine.length);
    for (let i = 1; i < fine.length; i++) {
      const a = fine[i - 1];
      const b = fine[i];
      cumulative[i] = cumulative[i - 1] + Math.hypot(b.x - a.x, b.z - a.z);
    }
    this.length = cumulative[fine.length - 1];
    const intervals = Math.round(this.length / SAMPLE_STEP);
    this.step = this.length / intervals;
    this.count = options.closed ? intervals : intervals + 1;

    const n = this.count;
    this.px = new Float32Array(n);
    this.py = new Float32Array(n);
    this.pz = new Float32Array(n);
    this.tx = new Float32Array(n);
    this.tz = new Float32Array(n);
    this.hw = new Float32Array(n);
    this.bank = new Float32Array(n);
    this.curvature = new Float32Array(n);
    this.leftOpen = new Uint8Array(n);
    this.rightOpen = new Uint8Array(n);
    this.bridge = new Uint8Array(n);
    this.controlS = new Float32Array(options.closed ? points.length + 1 : points.length);

    this.resample(points, fine, cumulative, options);
    this.computeFrames(options.bank);
    this.racingLine = computeRacingLine(this);
  }

  /** 控制點編號（可帶小數）轉換為沿線距離。 */
  distanceAt(param: number): number {
    const max = this.controlS.length - 1;
    const p = this.closed ? mod(param, max) : clamp(param, 0, max);
    const i = Math.min(Math.floor(p), max - 1);
    return lerp(this.controlS[i], this.controlS[i + 1], p - i);
  }

  wrapIndex(i: number): number {
    return this.closed ? mod(i, this.count) : clamp(i, 0, this.count - 1);
  }

  wrapS(s: number): number {
    return this.closed ? mod(s, this.length) : clamp(s, 0, this.length);
  }

  indexAt(s: number): number {
    return this.wrapIndex(Math.floor(this.wrapS(s) / this.step));
  }

  /** 取樣陣列在 index + u 處的線性內插值。 */
  value(array: Float32Array, index: number, u: number): number {
    return lerp(array[index], array[this.wrapIndex(index + 1)], u);
  }

  /** 取得沿線距離 s、橫向 lateral 的世界座標。 */
  pointAt(s: number, lateral: number, out: { x: number; y: number; z: number }): void {
    const w = this.wrapS(s) / this.step;
    const i = this.wrapIndex(Math.floor(w));
    const u = w - Math.floor(w);
    const tx = this.value(this.tx, i, u);
    const tz = this.value(this.tz, i, u);
    const len = Math.hypot(tx, tz) || 1;
    out.x = this.value(this.px, i, u) - (tz / len) * lateral;
    out.z = this.value(this.pz, i, u) + (tx / len) * lateral;
    out.y = this.value(this.py, i, u) + this.value(this.bank, i, u) * lateral;
  }

  yawAt(s: number): number {
    const i = this.indexAt(s);
    return Math.atan2(this.tx[i], this.tz[i]);
  }

  /** 在 [center - reach, center + reach] 內找最近點；reach 為 Infinity 時全域搜尋。 */
  project(x: number, z: number, center: number, reach: number, out: Projection): void {
    const full = reach * 2 + 1 >= this.count;
    const from = full ? 0 : center - reach;
    const to = full ? this.count - 1 : center + reach;
    let best = this.wrapIndex(center);
    let bestDistance = Infinity;
    for (let k = from; k <= to; k++) {
      const i = this.wrapIndex(k);
      const dx = x - this.px[i];
      const dz = z - this.pz[i];
      const d = dx * dx + dz * dz;
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    }
    this.refine(x, z, best, out);
    out.distSq = bestDistance;
  }

  private refine(x: number, z: number, nearest: number, out: Projection): void {
    const along = (x - this.px[nearest]) * this.tx[nearest] + (z - this.pz[nearest]) * this.tz[nearest];
    const canStepBack = this.closed || nearest > 0;
    const index = along < 0 && canStepBack ? this.wrapIndex(nearest - 1) : nearest;
    const next = this.wrapIndex(index + 1);
    const ex = this.px[next] - this.px[index];
    const ez = this.pz[next] - this.pz[index];
    const lengthSq = ex * ex + ez * ez;
    const raw = lengthSq > 1e-6 ? ((x - this.px[index]) * ex + (z - this.pz[index]) * ez) / lengthSq : 0;
    const u = clamp(raw, 0, 1);
    const tx = lerp(this.tx[index], this.tx[next], u);
    const tz = lerp(this.tz[index], this.tz[next], u);
    const len = Math.hypot(tx, tz) || 1;
    const cx = this.px[index] + ex * u;
    const cz = this.pz[index] + ez * u;
    out.index = index;
    out.u = u;
    out.s = (index + u) * this.step;
    out.lateral = (-(x - cx) * tz + (z - cz) * tx) / len;
  }

  private resample(
    points: readonly ControlPoint[],
    fine: ReturnType<typeof sampleSpline>,
    cumulative: Float64Array,
    options: RibbonOptions,
  ): void {
    const pointAt = (i: number): ControlPoint => points[options.closed ? i % points.length : Math.min(i, points.length - 1)];
    const isOpen = (edge: EdgeKind | undefined): number => (edge === 'open' ? 1 : 0);

    for (let i = 0, j = 0; i < fine.length; i++) {
      if (fine[i].param >= j - 1e-6 && j < this.controlS.length) this.controlS[j++] = cumulative[i];
    }
    let k = 0;
    for (let i = 0; i < this.count; i++) {
      const s = i * this.step;
      while (k < fine.length - 2 && cumulative[k + 1] < s) k++;
      const span = cumulative[k + 1] - cumulative[k] || 1;
      const f = clamp((s - cumulative[k]) / span, 0, 1);
      const a = fine[k];
      const b = fine[k + 1];
      this.px[i] = lerp(a.x, b.x, f);
      this.py[i] = lerp(a.y, b.y, f);
      this.pz[i] = lerp(a.z, b.z, f);
      const param = lerp(a.param, b.param, f);
      const base = Math.floor(param);
      const from = pointAt(base);
      const to = pointAt(base + 1);
      this.hw[i] = lerp(from.hw ?? options.hw, to.hw ?? options.hw, smoothstep(0, 1, param - base));
      const nearest = pointAt(Math.round(param));
      this.leftOpen[i] = isOpen(nearest.left);
      this.rightOpen[i] = isOpen(nearest.right);
      this.bridge[i] = nearest.bridge ? 1 : 0;
    }
  }

  private computeFrames(bankFactor: number): void {
    const n = this.count;
    for (let i = 0; i < n; i++) {
      const a = this.wrapIndex(i - 1);
      const b = this.wrapIndex(i + 1);
      const dx = this.px[b] - this.px[a];
      const dz = this.pz[b] - this.pz[a];
      const len = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / len;
      this.tz[i] = dz / len;
    }
    const heading = (i: number): number => Math.atan2(this.tx[i], this.tz[i]);
    for (let i = 0; i < n; i++) {
      const a = this.wrapIndex(i - CURVATURE_WINDOW);
      const b = this.wrapIndex(i + CURVATURE_WINDOW);
      const samples = this.closed ? CURVATURE_WINDOW * 2 : Math.max(1, b - a);
      // 右轉時 yaw 遞減，因此取負號讓右彎曲率為正
      this.curvature[i] = -wrapAngle(heading(b) - heading(a)) / (samples * this.step);
    }
    for (let i = 0; i < n; i++) {
      this.bank[i] = clamp(-this.curvature[i] * bankFactor, -MAX_BANK_SLOPE, MAX_BANK_SLOPE);
    }
  }
}
