import { clamp, inverseLerp, loopDelta, mod } from '../../core/math';
import type { ControlPoint, SurfaceKind, TrackDef } from '../../data/types';
import { joinBranch } from './joinBranch';
import { Ribbon, type Projection } from './Ribbon';
import { createFlow, flowSpeedAt, LIGHT_GRAVITY, rangeOn, type Flow, type SRange } from './zones';

/** 物件在賽道上的位置追蹤；車輛與投射物各持有一個。 */
export interface TrackCursor {
  ribbon: Ribbon;
  index: number;
  u: number;
  s: number;
  lateral: number;
  /** 換算到主線的沿線距離，用於排名與圈數。 */
  mainS: number;
}

export interface Branch {
  readonly ribbon: Ribbon;
  readonly fromS: number;
  readonly toS: number;
  /** 岔路對應的主線長度。 */
  readonly span: number;
  readonly aiChance: number;
  /** 沿岔路走這麼遠後，兩條路已經分開。 */
  readonly splitS: number;
}

export interface Ramp {
  readonly ribbon: Ribbon;
  readonly s: number;
  readonly lateral: number;
  readonly halfWidth: number;
  readonly length: number;
  readonly height: number;
}

export interface BoostPad {
  readonly ribbon: Ribbon;
  readonly s: number;
  readonly lateral: number;
}

export type GroundSurface = SurfaceKind | 'offroad' | 'void';

export const VOID_HEIGHT = -1e6;
export const PAD_HALF_WIDTH = 2.6;
export const PAD_HALF_LENGTH = 3.2;
const LOCAL_WINDOW = 14;
/** 換路時在預估位置前後搜尋的取樣數。 */
const CANDIDATE_WINDOW = 60;
const BRANCH_MARGIN = 24;
const BRANCH_LEAD = 30;
const LAYER_TOLERANCE = 5;
/** 路面比自己高出這麼多就不能換過去，否則在下層跳起時會被吸到上層。 */
const MAX_STEP_UP = 2;
/** 切換路面需要的優勢，避免在接合處來回跳動。 */
const SWITCH_HYSTERESIS = 0.12;

const newProjection = (): Projection => ({ index: 0, u: 0, s: 0, lateral: 0, distSq: 0 });

/** 賽道的幾何與查詢介面。所有查詢都是解析計算，不需要網格碰撞。 */
export class Track {
  readonly main: Ribbon;
  readonly branches: readonly Branch[];
  readonly ribbons: readonly Ribbon[];
  readonly ramps: readonly Ramp[];
  readonly pads: readonly BoostPad[];
  readonly flows: readonly Flow[];
  readonly lightGravity: readonly SRange[];
  readonly length: number;
  private readonly zones: readonly (SRange & { surface: SurfaceKind })[];
  private readonly gaps: readonly SRange[];
  private readonly scratch = newProjection();
  private readonly candidate = newProjection();

  constructor(readonly def: TrackDef) {
    const scaled = (p: ControlPoint): ControlPoint => ({ ...p, x: p.x * def.scale, z: p.z * def.scale });
    this.main = new Ribbon(def.points.map(scaled), {
      id: 0, closed: true, hw: def.hw, shoulder: def.shoulder, bank: def.bank, surface: 'road',
    });
    this.length = this.main.length;
    this.branches = def.branches.map((branch, i) => {
      const fromS = this.main.distanceAt(branch.from);
      const toS = this.main.distanceAt(branch.to);
      const onMain = (s: number): ControlPoint => {
        const p = { x: 0, y: 0, z: 0 };
        this.main.pointAt(s, 0, p);
        return p;
      };
      const points = [onMain(fromS), ...branch.points.map(scaled), onMain(toS)];
      // 兩端順著主線的方向銜接，車輛才能自然駛入與匯出
      const ends = { before: onMain(fromS - BRANCH_LEAD), after: onMain(toS + BRANCH_LEAD) };
      const ribbon = new Ribbon(points, {
        id: i + 1, closed: false, hw: branch.hw, shoulder: Math.min(2, def.shoulder), bank: 0, surface: branch.surface, ends,
      });
      joinBranch(ribbon, this.main);
      return { ribbon, fromS, toS, span: mod(toS - fromS, this.length), aiChance: branch.aiChance, splitS: this.splitOf(ribbon) };
    });
    this.ribbons = [this.main, ...this.branches.map((b) => b.ribbon)];
    const place = (p: { at: number; lane: number; branch?: number }) => {
      const ribbon = this.ribbonOf(p.branch);
      const s = ribbon.distanceAt(p.at);
      return { ribbon, s, lateral: p.lane * ribbon.hw[ribbon.indexAt(s)] };
    };
    this.ramps = def.ramps.map((r) => ({ ...place(r), halfWidth: r.halfWidth, length: r.length, height: r.height }));
    this.pads = def.boostPads.map(place);
    this.zones = def.zones.map((z) => ({ ...rangeOn(this.main, z), surface: z.surface }));
    this.gaps = def.gaps.map((g) => rangeOn(this.main, g));
    this.flows = (def.flows ?? []).map((flow) => createFlow(this.ribbonOf(flow.branch), flow));
    this.lightGravity = (def.lightGravity ?? []).map((range) => rangeOn(this.main, range));
  }

  ribbonOf(branch: number | undefined): Ribbon {
    return branch === undefined ? this.main : this.branches[branch].ribbon;
  }

  /** 以全域搜尋建立新的位置追蹤。 */
  createCursor(x: number, z: number): TrackCursor {
    this.main.project(x, z, 0, Infinity, this.scratch);
    const { index, u, s, lateral } = this.scratch;
    return { ribbon: this.main, index, u, s, lateral, mainS: s };
  }

  copyCursor(from: TrackCursor, to: TrackCursor): void {
    to.ribbon = from.ribbon;
    to.index = from.index;
    to.u = from.u;
    to.s = from.s;
    to.lateral = from.lateral;
    to.mainS = from.mainS;
  }

  /** 依新座標更新追蹤位置，並在岔路接合處選擇正確的路面。 */
  updateCursor(cursor: TrackCursor, x: number, y: number, z: number): void {
    const current = cursor.ribbon;
    current.project(x, z, cursor.index, LOCAL_WINDOW, this.scratch);
    let bestRibbon = current;
    // 衝出上層無護欄的邊緣時，下方若有主線就改由主線接手，車輛才會落在下層而不是掉出賽道
    const leavingDeck = current !== this.main && this.isPastOpenEdge(current, this.scratch);
    let bestScore = leavingDeck ? Infinity : this.fitScore(current, this.scratch, y) - SWITCH_HYSTERESIS;

    for (const ribbon of this.ribbons) {
      if (ribbon === current) continue;
      if (!this.isCandidate(cursor, ribbon)) continue;
      ribbon.project(x, z, this.expectedIndex(ribbon, cursor.mainS), CANDIDATE_WINDOW, this.candidate);
      const surface = this.heightOf(ribbon, this.candidate);
      if (surface - y > MAX_STEP_UP) continue;
      const score = this.fitScore(ribbon, this.candidate, leavingDeck ? Math.min(y, surface) : y);
      if (score < 1 && score < bestScore) {
        bestScore = score;
        bestRibbon = ribbon;
        Object.assign(this.scratch, this.candidate);
      }
    }
    cursor.ribbon = bestRibbon;
    cursor.index = this.scratch.index;
    cursor.u = this.scratch.u;
    cursor.s = this.scratch.s;
    cursor.lateral = this.scratch.lateral;
    cursor.mainS = this.toMainS(bestRibbon, cursor.s);
  }

  toMainS(ribbon: Ribbon, s: number): number {
    if (ribbon === this.main) return s;
    const branch = this.branches[ribbon.id - 1];
    return mod(branch.fromS + (s / ribbon.length) * branch.span, this.length);
  }

  /** 可行駛範圍的半寬（含路肩）。 */
  limitAt(cursor: TrackCursor): number {
    return cursor.ribbon.value(cursor.ribbon.hw, cursor.index, cursor.u) + cursor.ribbon.shoulder;
  }

  isEdgeOpen(cursor: TrackCursor): boolean {
    const { ribbon, index, lateral } = cursor;
    return (lateral < 0 ? ribbon.leftOpen[index] : ribbon.rightOpen[index]) === 1;
  }

  /** 地面高度；沒有地面時回傳 VOID_HEIGHT。 */
  groundHeight(cursor: TrackCursor): number {
    if (Math.abs(cursor.lateral) > this.limitAt(cursor) + 0.05 || this.inGap(cursor)) return VOID_HEIGHT;
    return this.surfaceHeight(cursor) + this.rampHeight(cursor);
  }

  /** 忽略缺口與跳台的路面高度，供掉落判定與生成物件使用。 */
  surfaceHeight(cursor: TrackCursor): number {
    return this.heightOf(cursor.ribbon, cursor);
  }

  rampHeight(cursor: TrackCursor): number {
    for (const ramp of this.ramps) {
      if (ramp.ribbon !== cursor.ribbon) continue;
      const along = cursor.s - ramp.s;
      if (along < 0 || along > ramp.length) continue;
      if (Math.abs(cursor.lateral - ramp.lateral) > ramp.halfWidth) continue;
      const t = along / ramp.length;
      return ramp.height * t * (0.45 + 0.55 * t);
    }
    return 0;
  }

  surfaceAt(cursor: TrackCursor): GroundSurface {
    if (this.inGap(cursor)) return 'void';
    const { ribbon, index, u } = cursor;
    if (Math.abs(cursor.lateral) > ribbon.value(ribbon.hw, index, u)) return 'offroad';
    if (ribbon !== this.main) return ribbon.surface;
    for (const zone of this.zones) if (cursor.s >= zone.from && cursor.s <= zone.to) return zone.surface;
    return ribbon.surface;
  }

  surfaceAtMain(s: number): SurfaceKind {
    return this.zones.find((zone) => s >= zone.from && s <= zone.to)?.surface ?? this.main.surface;
  }

  isGapAt(s: number): boolean {
    return this.gaps.some((gap) => s >= gap.from && s <= gap.to);
  }

  /** 主線前方 distance 公尺內是否有需要飛越的缺口。 */
  isGapAhead(mainS: number, distance: number): boolean {
    return this.gaps.some((gap) => {
      const ahead = loopDelta(mainS, gap.from, this.length);
      return ahead > 0 && ahead < distance;
    });
  }

  onBoostPad(cursor: TrackCursor): boolean {
    for (const pad of this.pads) {
      if (pad.ribbon !== cursor.ribbon) continue;
      if (Math.abs(cursor.s - pad.s) < PAD_HALF_LENGTH && Math.abs(cursor.lateral - pad.lateral) < PAD_HALF_WIDTH) return true;
    }
    return false;
  }

  /** 水流或輸送帶沿前進方向的速度；沒有則為 0。 */
  flowAt(ribbon: Ribbon, s: number, lateral: number): number {
    return this.flows.length === 0 ? 0 : flowSpeedAt(this.flows, ribbon, s, lateral);
  }

  /** 此處重力相對於一般路段的倍率；只作用於主線。 */
  gravityAt({ ribbon, mainS }: TrackCursor): number {
    return ribbon === this.main && this.lightGravity.some(({ from, to }) => mainS >= from && mainS <= to) ? LIGHT_GRAVITY : 1;
  }

  /** 掉落後的重生位置；落在跳台或缺口時移到缺口之後，避免重複掉落。 */
  safeRespawnS(mainS: number): number {
    for (const gap of this.gaps) {
      if (mainS > gap.from - 30 && mainS < gap.to + 4) return gap.to + 6;
    }
    return mainS;
  }

  /** 點是否位於某條路面的可行駛範圍內，供渲染決定哪些護欄要省略。 */
  isInsideOther(self: Ribbon, x: number, y: number, z: number, margin: number): boolean {
    for (const ribbon of this.ribbons) {
      if (ribbon === self) continue;
      ribbon.project(x, z, 0, Infinity, this.candidate);
      if (this.fitScore(ribbon, this.candidate, y, margin) < 1) return true;
    }
    return false;
  }

  private inGap(cursor: TrackCursor): boolean {
    if (cursor.ribbon !== this.main) return false;
    for (const gap of this.gaps) if (cursor.s >= gap.from && cursor.s <= gap.to) return true;
    return false;
  }

  /** 岔路中心離開主線可行駛範圍的位置。 */
  private splitOf(ribbon: Ribbon): number {
    for (let i = 0; i < ribbon.count; i++) {
      this.main.project(ribbon.px[i], ribbon.pz[i], 0, Infinity, this.scratch);
      if (Math.abs(this.scratch.lateral) > this.main.hw[this.scratch.index] + this.main.shoulder) return i * ribbon.step;
    }
    return ribbon.length;
  }

  private heightOf(ribbon: Ribbon, { index, u, lateral }: Pick<Projection, 'index' | 'u' | 'lateral'>): number {
    return ribbon.value(ribbon.py, index, u) + ribbon.value(ribbon.bank, index, u) * lateral;
  }

  private isPastOpenEdge(ribbon: Ribbon, { index, u, lateral }: Projection): boolean {
    const open = lateral < 0 ? ribbon.leftOpen : ribbon.rightOpen;
    return open[index] === 1 && Math.abs(lateral) > ribbon.value(ribbon.hw, index, u) + ribbon.shoulder;
  }

  /** 由主線進度估計在另一條路上的位置，只需搜尋附近而不必掃描整條路。 */
  private expectedIndex(ribbon: Ribbon, mainS: number): number {
    if (ribbon === this.main) return ribbon.indexAt(mainS);
    const { fromS, span } = this.branches[ribbon.id - 1];
    return ribbon.indexAt((clamp(loopDelta(fromS, mainS, this.length), 0, span) / span) * ribbon.length);
  }

  private isCandidate(cursor: TrackCursor, ribbon: Ribbon): boolean {
    if (ribbon === this.main) return true;
    if (cursor.ribbon !== this.main) return false;
    const branch = this.branches[ribbon.id - 1];
    const along = loopDelta(branch.fromS, cursor.mainS, this.length);
    return along > -BRANCH_MARGIN && along < branch.span + BRANCH_MARGIN;
  }

  /** 小於 1 表示在可行駛範圍內，越小越靠近中心線。 */
  private fitScore(ribbon: Ribbon, p: Projection, y: number, margin = 0): number {
    const pastEnd = !ribbon.closed && ((p.s <= 0.01 && p.index === 0) || p.s >= ribbon.length - 0.01);
    if (pastEnd) return Infinity;
    const limit = ribbon.value(ribbon.hw, p.index, p.u) + ribbon.shoulder - margin;
    const lateral = Math.abs(p.lateral);
    if (Math.abs(y - ribbon.value(ribbon.py, p.index, p.u)) > LAYER_TOLERANCE) return Infinity;
    if (lateral > limit) return 1 + lateral - limit;
    const roadHalf = ribbon.value(ribbon.hw, p.index, p.u);
    // 路面優先於路肩：路面內 0~0.5，路肩 0.5~1
    if (lateral <= roadHalf) return (0.5 * lateral) / roadHalf;
    return 0.5 + 0.5 * inverseLerp(roadHalf, limit, clamp(lateral, roadHalf, limit)) * 0.99;
  }
}
