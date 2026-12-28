import { clamp, damp, lerpAngle, loopDelta, wrapAngle } from '../../core/math';
import type { DifficultyDef } from '../../data/types';
import { ITEM_BEHAVIORS } from '../items/registry';
import { MAX_SLOTS } from '../items/ItemSystem';
import type { Kart, KartInput } from '../kart/Kart';
import { TUNING } from '../kart/tuning';
import type { RaceWorld } from '../race/RaceWorld';
import type { Branch } from '../track/Track';

const LOOKAHEAD_BASE = 7;
const LOOKAHEAD_PER_SPEED = 0.42;
const STEER_GAIN = 2.8;
const DRIFT_CURVATURE = 0.0155;
const DRIFT_EXIT_CURVATURE = 0.009;
const DRIFT_HEADING_WEIGHT = 0.6;
const MAX_TURN_RATE = 1.75;
const SCAN_RANGE = 34;
const AVOID_WIDTH = 2.9;
const STUCK_SPEED = 3;
const STUCK_TIME = 1.4;
const REVERSE_TIME = 0.9;

/**
 * AI 駕駛：只透過 KartInput 操作車輛，與玩家遵守完全相同的物理規則。
 * 流程為「選目標點 → 轉向 → 決定甩尾與煞車 → 決定道具」。
 */
export class AiDriver {
  private readonly target = { x: 0, y: 0, z: 0 };
  private readonly personalLane: number;
  /** 希望與玩家維持的距離；讓車群散開而不是擠成一團。 */
  private readonly packOffset: number;
  private laneOffset = 0;
  private branch: Branch | null = null;
  private branchDecidedLap = -99;
  private drifting = false;
  private driftGoal = 1;
  private stuckTime = 0;
  private reverseTime = 0;
  private itemDelay = 0;

  constructor(private readonly kart: Kart, private readonly world: RaceWorld, private readonly difficulty: DifficultyDef) {
    this.personalLane = world.rng.range(-1.6, 1.6);
    this.packOffset = world.rng.range(-55, 22);
  }

  think(input: KartInput, dt: number): void {
    this.updatePace();
    this.updateBranch();
    this.updateLane(dt);
    this.pickTarget();
    this.drive(input, dt);
    this.useItems(input, dt);
  }

  private updatePace(): void {
    const { kart, world, difficulty } = this;
    if (kart.isPlayer) {
      kart.paceScale = 1;
      return;
    }
    const player = world.player;
    const gap = player ? player.progress + this.packOffset - kart.progress : 0;
    // 落後時追趕、領先時放慢；幅度有限，玩家開得好仍能拉開差距
    const catchUp = clamp(gap / 130, -1, 1);
    const band = catchUp > 0 ? catchUp * 0.07 : catchUp * 0.05;
    kart.paceScale = difficulty.aiPace + band * difficulty.rubberBand;
  }

  private updateBranch(): void {
    const { kart, world } = this;
    const { track } = world;
    if (kart.cursor.ribbon !== track.main) {
      // 已進入岔路：清除目標，否則回到主線後會想掉頭
      this.branch = null;
      return;
    }
    for (const branch of track.branches) {
      const distance = loopDelta(kart.cursor.mainS, branch.fromS, track.length);
      if (distance > 0 && distance < 60 && this.branchDecidedLap !== kart.lap) {
        this.branchDecidedLap = kart.lap;
        this.branch = world.rng.chance(branch.aiChance) ? branch : null;
      }
      if (this.branch === branch && distance < -20 && distance > -200) this.branch = null;
    }
  }

  /** 橫向偏移：個人習慣走線，加上閃避陷阱、撿道具箱與金幣。 */
  private updateLane(dt: number): void {
    const { kart, world } = this;
    const { cursor } = kart;
    let desired = this.personalLane;
    let bestScore = 0;
    const line = cursor.ribbon.racingLine[cursor.index];

    for (const pickup of world.pickups) {
      if (pickup.cooldown > 0 || pickup.ribbon !== cursor.ribbon) continue;
      if (pickup.kind === 'box' && (kart.items.length >= MAX_SLOTS || kart.rouletteItem)) continue;
      const ahead = this.aheadOf(pickup.s);
      if (ahead < 4 || ahead > SCAN_RANGE) continue;
      const shift = Math.abs(pickup.lateral - cursor.lateral);
      const score = (pickup.kind === 'box' ? 2 : 0.8) / (1 + shift * 0.5);
      if (score > bestScore) {
        bestScore = score;
        desired = pickup.lateral - line;
      }
    }
    desired = this.avoid(desired + line) - line;
    this.laneOffset = damp(this.laneOffset, desired, 2.6, dt);
  }

  private avoid(lane: number): number {
    const { kart, world, difficulty } = this;
    let result = lane;
    const dodge = (s: number, lateral: number): void => {
      const ahead = this.aheadOf(s);
      if (ahead < 1 || ahead > SCAN_RANGE * (0.5 + difficulty.aiSkill * 0.5)) return;
      const gap = result - lateral;
      if (Math.abs(gap) < AVOID_WIDTH) result = lateral + (gap >= 0 ? AVOID_WIDTH : -AVOID_WIDTH);
    };
    for (const e of world.entities) {
      if ((e.kind === 'slime' || e.kind === 'bomb') && e.cursor.ribbon === kart.cursor.ribbon) dodge(e.cursor.s, e.cursor.lateral);
    }
    if (kart.cursor.ribbon === world.track.main) for (const h of world.hazards) dodge(h.s, h.lateral);
    if (kart.rushing) return result;
    for (const other of world.karts) {
      if (other === kart || other.cursor.ribbon !== kart.cursor.ribbon) continue;
      const slower = other.speed < kart.speed - 1.5;
      if (slower && this.aheadOf(other.cursor.s) < 12) dodge(other.cursor.s, other.cursor.lateral);
    }
    return result;
  }

  private aheadOf(s: number): number {
    const { ribbon, s: own } = this.kart.cursor;
    return ribbon.closed ? loopDelta(own, s, ribbon.length) : s - own;
  }

  /** 沿目前路線取前方目標點，跨越岔路接合處時自動換到下一條路面。 */
  private pickTarget(): void {
    const { kart, world } = this;
    const { track } = world;
    const { cursor } = kart;
    const reach = LOOKAHEAD_BASE + Math.max(0, kart.speed) * LOOKAHEAD_PER_SPEED;
    let ribbon = cursor.ribbon;
    let s = cursor.s + reach;

    if (ribbon !== track.main) {
      const current = track.branches[ribbon.id - 1];
      if (s > ribbon.length) {
        s = current.toS + (s - ribbon.length);
        ribbon = track.main;
      }
    } else if (this.branch) {
      const past = loopDelta(this.branch.fromS, cursor.mainS, track.length) + reach;
      if (past > 0) {
        ribbon = this.branch.ribbon;
        s = past;
      }
    }
    const index = ribbon.indexAt(s);
    const limit = Math.max(0.5, ribbon.hw[index] - 1.7);
    ribbon.pointAt(s, clamp(ribbon.racingLine[index] + this.laneOffset, -limit, limit), this.target);
  }

  private drive(input: KartInput, dt: number): void {
    const { kart } = this;
    const wanted = Math.atan2(this.target.x - kart.x, this.target.z - kart.z);
    // 右轉為正，而右轉時 yaw 遞減
    // 甩尾時以車頭方向估計放開後的去向，提早收尾
    const heading = kart.driftDir !== 0 ? lerpAngle(kart.moveYaw, kart.yaw, DRIFT_HEADING_WEIGHT) : kart.moveYaw;
    const error = -wrapAngle(wanted - heading);
    if (this.recover(input, error, dt)) return;

    const curve = this.curvatureAhead();
    input.throttle = 1;
    input.brake = 0;
    input.steer = clamp(error * STEER_GAIN, -1, 1);
    this.updateDrift(input, curve, error);

    const turnDemand = Math.abs(curve) * kart.speed;
    if (turnDemand > MAX_TURN_RATE && Math.abs(error) > 0.3 && kart.comet <= 0) input.throttle = 0;
  }

  private updateDrift(input: KartInput, curve: number, error: number): void {
    const { kart, difficulty, world } = this;
    if (this.drifting) {
      const agrees = kart.driftDir === 0 || Math.sign(curve) === kart.driftDir;
      const almostCharged = kart.driftTier < this.driftGoal && kart.driftCharge > 0.3;
      const tolerance = almostCharged ? 0.42 : 0.26;
      const straight = Math.abs(curve) < (almostCharged ? DRIFT_EXIT_CURVATURE * 0.4 : DRIFT_EXIT_CURVATURE);
      const exiting = straight || !agrees || error * kart.driftDir < -tolerance;
      const charged = kart.driftTier >= this.driftGoal && Math.abs(curve) < DRIFT_CURVATURE;
      if (exiting || charged || kart.stunned || kart.comet > 0) this.drifting = false;
    } else {
      const sharp = Math.abs(curve) > DRIFT_CURVATURE && error * curve > 0 && Math.abs(input.steer) > 0.3;
      const capable = kart.grounded && kart.speed > TUNING.driftMinSpeed * 1.4 && kart.comet <= 0;
      if (sharp && capable && world.rng.chance(0.02 + difficulty.aiSkill * 0.16)) {
        this.drifting = true;
        this.driftGoal = 1 + world.rng.int(1 + Math.round(difficulty.aiSkill * 2));
      }
    }
    input.drift = this.drifting;
    // 空中按下甩尾鍵可做特技
    if (!this.drifting && kart.trickReady && !kart.tricked && world.rng.chance(difficulty.aiSkill * 0.12)) input.drift = true;
  }

  /** 前方一段路的平均曲率，近處權重較高。 */
  private curvatureAhead(): number {
    const { ribbon, index } = this.kart.cursor;
    let sum = 0;
    let weight = 0;
    for (let i = 2; i <= 14; i += 3) {
      const w = 1 / (1 + i * 0.08);
      sum += ribbon.curvature[ribbon.wrapIndex(index + i)] * w;
      weight += w;
    }
    return sum / weight;
  }

  /** 卡住時倒車脫困。回傳是否正在處理。 */
  private recover(input: KartInput, error: number, dt: number): boolean {
    const { kart } = this;
    this.stuckTime = Math.abs(kart.speed) < STUCK_SPEED && !kart.stunned ? this.stuckTime + dt : 0;
    if (this.stuckTime > STUCK_TIME) {
      this.reverseTime = REVERSE_TIME;
      this.stuckTime = 0;
    }
    if (this.reverseTime <= 0) return false;
    this.reverseTime -= dt;
    input.throttle = 0;
    input.brake = 1;
    input.drift = false;
    input.steer = -Math.sign(error);
    return true;
  }

  private useItems(input: KartInput, dt: number): void {
    const { kart, world, difficulty } = this;
    input.useItem = false;
    input.aimBack = false;
    if (kart.items.length === 0 || kart.finished) {
      this.itemDelay = world.rng.range(0.6, 3.2 - difficulty.aiSkill * 1.8);
      return;
    }
    this.itemDelay -= dt;
    if (this.itemDelay > 0) return;
    const decision = ITEM_BEHAVIORS[kart.items[0].id].aiDecision(kart, world);
    if (decision === 'hold') return;
    input.useItem = true;
    input.aimBack = decision === 'useBack';
    this.itemDelay = world.rng.range(0.7, 2);
  }
}
