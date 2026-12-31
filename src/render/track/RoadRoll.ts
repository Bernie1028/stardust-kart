import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { clamp, lerp } from '../../core/math';
import type { Ribbon } from '../../sim/track/Ribbon';
import type { Track } from '../../sim/track/Track';

/** 旋轉軸在路面上方的高度；路面因此繞成螺旋，而不只是原地扭轉。 */
const AXIS_HEIGHT = 6;
/** 頭尾各占多少比例用來加速與減速旋轉。 */
const EASE = 0.25;
/** 護欄外仍一起旋轉的範圍，涵蓋過彎時甩到路外的鏡頭。 */
const SIDE_REACH = 12;
const BELOW_REACH = 6;
const ABOVE_REACH = 14;
const TURN = Math.PI * 2;

/** 0 到 1 的旋轉進度；兩端的速度為零，中段等速。 */
const turnProgress = (x: number): number => {
  if (x < EASE) return (x * x) / (2 * EASE * (1 - EASE));
  if (x > 1 - EASE) return 1 - turnProgress(1 - x);
  return (x - EASE / 2) / (1 - EASE);
};
const turnRate = (x: number): number => Math.min(1, x / EASE, (1 - x) / EASE) / (1 - EASE);

/**
 * 讓一段路面繞著前進方向翻滾 360 度，只影響畫面。
 * 模擬仍把這段路當成平路；繪製時再把平路座標換算到翻滾後的位置，因此不影響手感與成績。
 */
export class RoadRoll {
  /** 每前進 1 公尺最多轉幾弧度。 */
  readonly maxTwist: number;
  private readonly bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  private readonly at = { index: 0, u: 0, s: 0, lateral: 0, distSq: 0 };
  private readonly center: number;
  private readonly reach: number;
  private readonly forward = new Vector3();
  private readonly slant = new Vector3();
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly origin = new Vector3();
  private readonly flat = new Matrix4();
  private readonly frame = new Matrix4();
  private readonly rotation = new Quaternion();

  static of(track: Track): RoadRoll | null {
    const range = track.def.roll;
    return range ? new RoadRoll(track.main, track.main.distanceAt(range.from), track.main.distanceAt(range.to)) : null;
  }

  private constructor(private readonly ribbon: Ribbon, readonly from: number, readonly to: number) {
    this.maxTwist = (TURN * turnRate(0.5)) / (to - from);
    const [first, last] = [ribbon.indexAt(from), ribbon.indexAt(to)];
    this.center = Math.round((first + last) / 2);
    this.reach = Math.ceil((last - first) / 2) + 2;
    const margin = ribbon.hw[this.center] + ribbon.shoulder + SIDE_REACH;
    for (let i = first; i <= last; i++) {
      this.bounds.minX = Math.min(this.bounds.minX, ribbon.px[i] - margin);
      this.bounds.maxX = Math.max(this.bounds.maxX, ribbon.px[i] + margin);
      this.bounds.minZ = Math.min(this.bounds.minZ, ribbon.pz[i] - margin);
      this.bounds.maxZ = Math.max(this.bounds.maxZ, ribbon.pz[i] + margin);
    }
  }

  contains(ribbon: Ribbon, s: number): boolean {
    return ribbon === this.ribbon && s > this.from && s < this.to;
  }

  /** 旋轉軸在沿線距離 s 處的位置。 */
  axisAt(s: number, out: Vector3): Vector3 {
    this.ribbon.pointAt(s, 0, out);
    out.y += AXIS_HEIGHT;
    return out;
  }

  /** 平路座標 (x, y, z) 附近的物體該如何移動與轉向；不在翻滾範圍內時 out 為單位矩陣並回傳 false。 */
  frameAt(x: number, y: number, z: number, out: Matrix4): boolean {
    out.identity();
    const { bounds, ribbon, at, forward, right, up, origin } = this;
    if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) return false;
    this.locate(x, z);
    const { index, u, s, lateral } = at;
    if (s <= this.from || s >= this.to || Math.abs(lateral) > ribbon.hw[index] + ribbon.shoulder + SIDE_REACH) return false;
    const roadY = ribbon.value(ribbon.py, index, u);
    if (y < roadY - BELOW_REACH || y > roadY + ABOVE_REACH) return false;

    const next = ribbon.wrapIndex(index + 1);
    forward.set(lerp(ribbon.tx[index], ribbon.tx[next], u), 0, lerp(ribbon.tz[index], ribbon.tz[next], u)).normalize();
    right.set(-forward.z, 0, forward.x);
    // 路面本身的坡度不會跟著翻轉，翻轉前後都要計入，車身才會貼合
    const slope = (ribbon.py[next] - ribbon.py[index]) / ribbon.step;
    this.slant.copy(forward).setY(slope).normalize();
    this.flat.makeBasis(right, up.crossVectors(right, this.slant), this.slant).setPosition(x, y, z);

    const progress = clamp((s - this.from) / (this.to - this.from), 0, 1);
    const angle = TURN * turnProgress(progress);
    const twist = (TURN * turnRate(progress)) / (this.to - this.from);
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const height = y - roadY - AXIS_HEIGHT;
    // 與旋轉軸的偏移量轉了 angle 之後的橫向與垂直分量
    const across = lateral * cos - height * sin;
    const above = lateral * sin + height * cos;
    origin.set(x, y, z).addScaledVector(right, across - lateral);
    origin.y += above - height;
    // 路面是扭轉的曲面：前進方向會隨離軸距離傾斜，車身須貼合該處的切面
    forward.addScaledVector(right, -above * twist);
    forward.y += across * twist + slope;
    forward.normalize();
    right.multiplyScalar(cos);
    right.y = sin;
    up.crossVectors(right, forward).normalize();
    right.crossVectors(forward, up);
    out.makeBasis(right, up, forward).setPosition(origin).multiply(this.flat.invert());
    return true;
  }

  /**
   * 求出點在路線上的位置。Ribbon.project 以直線段計算，彎道外側每過一個取樣點會跳動幾公分，
   * 翻滾時會放大成路面折角；這裡以兩端切線內插，結果在取樣點之間連續。
   */
  private locate(x: number, z: number): void {
    const { ribbon, at } = this;
    ribbon.project(x, z, this.center, this.reach, at);
    const ahead = (i: number): number => (x - ribbon.px[i]) * ribbon.tx[i] + (z - ribbon.pz[i]) * ribbon.tz[i];
    let { index } = at;
    let next = ribbon.wrapIndex(index + 1);
    if (ahead(index) < 0) [index, next] = [ribbon.wrapIndex(index - 1), index];
    else if (ahead(next) > 0) [index, next] = [next, ribbon.wrapIndex(next + 1)];
    const [before, after] = [ahead(index), ahead(next)];
    const u = before - after > 1e-6 ? clamp(before / (before - after), 0, 1) : 0;
    const tx = lerp(ribbon.tx[index], ribbon.tx[next], u);
    const tz = lerp(ribbon.tz[index], ribbon.tz[next], u);
    const dx = x - lerp(ribbon.px[index], ribbon.px[next], u);
    const dz = z - lerp(ribbon.pz[index], ribbon.pz[next], u);
    at.index = index;
    at.u = u;
    at.s = (index + u) * ribbon.step;
    at.lateral = (dz * tx - dx * tz) / (Math.hypot(tx, tz) || 1);
  }

  /** 把平路座標換算為畫面座標，直接改寫 point。 */
  mapPoint(point: Vector3): Vector3 {
    return this.frameAt(point.x, point.y, point.z, this.frame) ? point.applyMatrix4(this.frame) : point;
  }

  /** 把依平路座標擺好的物體或鏡頭移到翻滾後的位置；呼叫前須重新設定位置與方向。 */
  carry(object: Object3D): void {
    const { x, y, z } = object.position;
    if (!this.frameAt(x, y, z, this.frame)) return;
    object.position.applyMatrix4(this.frame);
    object.quaternion.premultiply(this.rotation.setFromRotationMatrix(this.frame));
  }
}
