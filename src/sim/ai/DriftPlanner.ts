import { wrapAngle } from '../../core/math';
import type { Rng } from '../../core/Rng';
import type { DifficultyDef } from '../../data/types';
import type { Kart, KartInput } from '../kart/Kart';
import { driftSteerFor } from '../kart/drift';
import { TUNING } from '../kart/tuning';

/** 彎道至少這麼急才值得開始甩尾。 */
const START_CURVATURE = 0.009;
/** 比這更直的路段撐不住甩尾，視為彎道結束。 */
const HOLD_CURVATURE = 0.005;
const SCAN_SAMPLES = 70;
/** 掃描時允許的短暫平直段。 */
const STRAIGHT_TOLERANCE = 4;
const START_ERROR = 0.05;
const HEADING_GAIN = 1.6;
/** 走線切得比目標更內側超過此角度就放開，否則會撞上內側護欄。 */
const OVERSHOOT = 0.2;
/** 差一點就集滿時容許多切一些。 */
const OVERSHOOT_NEAR_TIER = 0.44;
const NEAR_TIER = 0.25;
/** 小跳到進入甩尾最多等這麼久，逾時代表方向不足，放棄這次。 */
const ENTRY_TIMEOUT = 0.6;
const EDGE_SCAN = 8;
const EDGE_RESERVE = 5;
const ENTRY_STEER = 0.6;
const MIN_SPEED = TUNING.driftMinSpeed * 1.35;

/**
 * 決定何時甩尾、撐多久、方向盤打多少。
 * 技術越好的車手反應越快、目標階級越高，因此難度差異來自駕駛方式，而不只是極速。
 */
export class DriftPlanner {
  private active = false;
  private goal = 1;
  private dir = 0;
  private entryTime = 0;
  /** 這次是否已真正進入甩尾；進入後又中斷代表撞牆或被撞。 */
  private engaged = false;
  /** 目前這個彎的方向（0 為直路），以及這個彎要不要甩尾。 */
  private corner = 0;
  private willing = false;

  constructor(private readonly kart: Kart, private readonly difficulty: DifficultyDef, private readonly rng: Rng) {}

  get isActive(): boolean {
    return this.active;
  }

  /** 放棄目前的甩尾，供倒車脫困時使用。 */
  reset(): void {
    this.active = false;
  }

  /** wantedYaw 為前往目標點的方向；會覆寫 input 的 steer 與 drift。 */
  update(input: KartInput, wantedYaw: number, dt: number, allowed: boolean): void {
    const { kart } = this;
    this.updateCorner();
    const blocked = !allowed || kart.stunned || kart.falling || kart.comet > 0;
    this.entryTime = kart.driftDir === 0 ? this.entryTime + dt : 0;
    if (this.active) this.active = !blocked && this.shouldHold(wantedYaw);
    else if (!blocked) this.tryStart(wantedYaw);
    input.drift = this.active;
    if (!this.active) return;
    // 落地時需要明確的方向才會進入甩尾
    input.steer = kart.driftDir === 0 ? this.dir * ENTRY_STEER : this.steerInDrift(wantedYaw);
  }

  /** 每進入一個新的彎才決定一次，否則每格都擲骰等於一定會甩。 */
  private updateCorner(): void {
    const curve = this.curvatureAt(4);
    const corner = Math.abs(curve) > HOLD_CURVATURE ? Math.sign(curve) : 0;
    if (corner !== 0 && corner !== this.corner) this.willing = this.rng.chance(this.difficulty.aiDrift);
    this.corner = corner;
  }

  private tryStart(wantedYaw: number): void {
    const { kart } = this;
    if (!this.willing) return;
    if (!kart.grounded || kart.driftHeld || kart.speed < MIN_SPEED) return;
    const curve = this.curvatureAt(4);
    const dir = Math.sign(curve);
    if (this.nearOpenEdge(dir)) return;
    const turning = Math.abs(curve) > START_CURVATURE && this.errorTo(wantedYaw) * dir > START_ERROR;
    if (!turning || !this.rng.chance(0.03 + this.difficulty.aiSkill * 0.2)) return;
    const reachable = this.reachableTier(dir);
    if (reachable === 0) return;
    this.goal = Math.min(reachable, this.ambition());
    this.active = true;
    this.dir = dir;
    this.entryTime = 0;
    this.engaged = false;
  }

  /** 這次願意集到第幾階：新手多半一階就放，高手會等到二、三階。 */
  private ambition(): number {
    return 1 + (this.rng.chance(this.difficulty.aiSkill * 1.1 - 0.1) ? 1 : 0) + (this.rng.chance(this.difficulty.aiSkill * 1.3 - 0.5) ? 1 : 0);
  }

  private shouldHold(wantedYaw: number): boolean {
    const { kart } = this;
    if (kart.driftDir === 0) return !this.engaged && this.entryTime < ENTRY_TIMEOUT;
    this.engaged = true;
    if (this.nearOpenEdge(kart.driftDir)) return false;
    if (kart.driftTier >= this.goal) return false;
    const next = TUNING.driftTiers[kart.driftTier].charge;
    const limit = next - kart.driftCharge < NEAR_TIER ? OVERSHOOT_NEAR_TIER : OVERSHOOT;
    return this.errorTo(wantedYaw) * kart.driftDir > -limit;
  }

  /** 甩尾時車子會自己轉，方向盤只負責修正到需要的轉彎速率。 */
  private steerInDrift(wantedYaw: number): number {
    const { kart } = this;
    const rate = (this.curvatureAt(3) * kart.speed + this.errorTo(wantedYaw) * HEADING_GAIN) * kart.driftDir;
    // 轉得太緩就集不到氣，寧可切內側一些再放開
    return kart.driftDir * driftSteerFor(Math.max(rate / kart.handlingStat, TUNING.driftFullChargeTurn));
  }

  /** 右轉為正，而右轉時 yaw 遞減。 */
  private errorTo(wantedYaw: number): number {
    return -wrapAngle(wantedYaw - this.kart.moveYaw);
  }

  /** 以剩餘彎道長度估計最多能集到第幾階。 */
  private reachableTier(dir: number): number {
    const { kart } = this;
    const { ribbon, index } = kart.cursor;
    let end = 0;
    for (let i = 1; i <= SCAN_SAMPLES && i - end <= STRAIGHT_TOLERANCE; i++) {
      if (ribbon.curvature[ribbon.wrapIndex(index + i)] * dir > HOLD_CURVATURE) end = i;
    }
    const seconds = (end * ribbon.step) / kart.speed;
    return TUNING.driftTiers.filter((tier) => tier.charge / kart.handlingStat < seconds).length;
  }

  /** 內側沒有護欄又已經靠邊時，繼續甩尾會直接衝出賽道。 */
  private nearOpenEdge(dir: number): boolean {
    const { ribbon, index, lateral } = this.kart.cursor;
    const open = dir > 0 ? ribbon.rightOpen : ribbon.leftOpen;
    return open[ribbon.wrapIndex(index + EDGE_SCAN)] + open[index] > 0 && lateral * dir > ribbon.hw[index] - EDGE_RESERVE;
  }

  private curvatureAt(ahead: number): number {
    const { ribbon, index } = this.kart.cursor;
    return (ribbon.curvature[ribbon.wrapIndex(index + ahead)] + ribbon.curvature[ribbon.wrapIndex(index + ahead * 2)]) / 2;
  }
}
