import { clamp, damp, loopDelta, wrapAngle } from '../../core/math';
import type { DifficultyDef } from '../../data/types';
import { ITEM_BEHAVIORS } from '../items/registry';
import { MAX_SLOTS } from '../items/ItemSystem';
import type { Kart, KartInput } from '../kart/Kart';
import type { RaceWorld } from '../race/RaceWorld';
import { COW, lateralAfter } from '../race/animals';
import { isHammerDeadly, type Hammer } from '../race/hammers';
import type { Branch } from '../track/Track';
import { DriftPlanner } from './DriftPlanner';
import { GearPlanner } from './GearPlanner';

const LOOKAHEAD_BASE = 7;
const LOOKAHEAD_PER_SPEED = 0.42;
const STEER_GAIN = 2.8;
const MAX_TURN_RATE = 1.75;
const SCAN_RANGE = 34;
/** 目標點離路緣的距離；沒有護欄時多留一些，因為朝前方目標直線開會切進彎道內側。 */
const EDGE_MARGIN = 1.7;
const OPEN_EDGE_MARGIN = 4.5;
const AVOID_WIDTH = 2.9;
const COW_WIDTH = 4.2;
/** 比 AVOID_WIDTH 寬，靠路邊的土撥鼠才會從路中央那側閃過。 */
const GROUNDHOG_WIDTH = 3;
const HAMMER_MARGIN = 2;
/** 估計到達時間的誤差（秒）：重錘在這段時間前後會落下就閃開。 */
const HAMMER_SLACK = 0.3;
/** 提早這麼遠選擇順向的輸送帶。 */
const FLOW_LOOKAHEAD = 22;
const BRANCH_APPROACH = 40;
/** 開始考慮是否走岔路的距離。 */
const BRANCH_DECIDE = 60;
/** 至少過入口這麼遠才算選定路線：在岔路上就走到底，還在主線就放棄，否則會對著隔牆轉向。 */
const MIN_COMMIT = 40;
const commitOf = (branch: Branch): number => Math.max(MIN_COMMIT, branch.splitS);
/** 缺口前這段距離不放慢，否則較慢的對手會跳不過去。 */
const GAP_RUN_UP = 90;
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
  /** 最近一次在哪條岔路、第幾圈做過決定；同一個路口每圈只決定一次。 */
  private decided: { readonly branch: Branch; readonly lap: number } | null = null;
  private readonly drift: DriftPlanner;
  private readonly gears: GearPlanner;
  private stuckTime = 0;
  private reverseTime = 0;
  private itemDelay = 0;

  constructor(private readonly kart: Kart, private readonly world: RaceWorld, private readonly difficulty: DifficultyDef) {
    this.drift = new DriftPlanner(kart, difficulty, world.rng);
    this.gears = new GearPlanner(kart, world, difficulty);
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
    const pace = difficulty.aiPace + band * difficulty.rubberBand;
    kart.paceScale = world.track.isGapAhead(kart.cursor.mainS, GAP_RUN_UP) ? Math.max(1, pace) : pace;
  }

  private updateBranch(): void {
    const { kart, world } = this;
    const { track } = world;
    const { ribbon } = kart.cursor;
    if (ribbon !== track.main) {
      // 確定駛入後才清除目標，否則回到主線後會想掉頭
      if (kart.cursor.s > commitOf(track.branches[ribbon.id - 1])) this.branch = null;
      return;
    }
    for (const branch of track.branches) {
      const distance = loopDelta(kart.cursor.mainS, branch.fromS, track.length);
      if (distance > 0 && distance < BRANCH_DECIDE && !(this.decided?.branch === branch && this.decided.lap === kart.lap)) {
        this.decided = { branch, lap: kart.lap };
        this.branch = world.rng.chance(branch.aiChance) ? branch : null;
      }
      if (this.branch === branch && (distance < -commitOf(branch) || distance > BRANCH_DECIDE)) this.branch = null;
    }
  }

  /** 岔路口附近不甩尾：要進岔路的會錯過入口，走主線的會被甩進岔路。 */
  private isAtFork(): boolean {
    const { cursor } = this.kart;
    if (this.isStraying()) return true;
    if (!this.branch) return false;
    return loopDelta(cursor.mainS, this.branch.fromS, this.world.track.length) < BRANCH_APPROACH;
  }

  /** 沒打算走岔路，卻在入口重疊處貼著內線而被算在岔路上。 */
  private isStraying(): boolean {
    const { ribbon, s } = this.kart.cursor;
    const { main, branches } = this.world.track;
    if (ribbon === main) return false;
    const current = branches[ribbon.id - 1];
    return s <= commitOf(current) && this.branch !== current;
  }

  /** 橫向偏移：個人習慣走線，加上閃避陷阱、撿道具箱與金幣。 */
  private updateLane(dt: number): void {
    const { kart, world } = this;
    const { cursor } = kart;
    const line = cursor.ribbon.racingLine[cursor.index];
    let desired = this.flowLane(line) ?? this.personalLane;
    let bestScore = 0;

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
    const wanted = this.avoid(desired + line);
    const lane = this.gears.chooseLane(wanted);
    // 穿過齒輪需要準確的位置，改以目標點的行車線換算；其他時候沿用目前位置
    desired = lane - (this.gears.isActive ? this.lineAhead() : line);
    this.laneOffset = damp(this.laneOffset, desired, 2.6, dt);
  }

  private lineAhead(): number {
    const { ribbon, s } = this.kart.cursor;
    return ribbon.racingLine[ribbon.indexAt(ribbon.wrapS(s + this.reach))];
  }

  /** 行車目標點離車輛的距離。 */
  private get reach(): number {
    return LOOKAHEAD_BASE + Math.max(0, this.kart.speed) * LOOKAHEAD_PER_SPEED;
  }

  /** 左右兩側流向不同時，靠向較快的一側；沒有差別則為 null。 */
  private flowLane(line: number): number | null {
    const { track } = this.world;
    const { ribbon, s } = this.kart.cursor;
    const ahead = ribbon.wrapS(s + FLOW_LOOKAHEAD);
    const lane = ribbon.hw[ribbon.indexAt(ahead)] / 2;
    const gain = track.flowAt(ribbon, ahead, lane) - track.flowAt(ribbon, ahead, -lane);
    return gain === 0 ? null : Math.sign(gain) * lane - line;
  }

  /** 依目前車速估計到達時，重錘是否正在落下或壓在地面。 */
  private willBeStruck(hammer: Hammer): boolean {
    const arrival = this.world.time + this.aheadOf(hammer.s) / Math.max(8, this.kart.speed);
    return [-HAMMER_SLACK, 0, HAMMER_SLACK].some((slack) => isHammerDeadly(hammer, arrival + slack));
  }

  private avoid(lane: number): number {
    const { kart, world, difficulty } = this;
    let result = lane;
    const dodge = (s: number, lateral: number, width = AVOID_WIDTH): void => {
      const ahead = this.aheadOf(s);
      if (ahead < 1 || ahead > SCAN_RANGE * (0.5 + difficulty.aiSkill * 0.5)) return;
      const gap = result - lateral;
      if (Math.abs(gap) >= width) return;
      // 靠近路緣的障礙只能從路中央那側閃過
      const isBlocked = Math.abs(lateral + Math.sign(gap || 1) * width) > kart.cursor.ribbon.hw[kart.cursor.index] - EDGE_MARGIN;
      const nearer = gap >= 0 ? 1 : -1;
      const side = isBlocked && width > AVOID_WIDTH ? -Math.sign(lateral) || nearer : nearer;
      result = lateral + side * width;
    };
    for (const e of world.entities) {
      if ((e.kind === 'slime' || e.kind === 'bomb') && e.cursor.ribbon === kart.cursor.ribbon) dodge(e.cursor.s, e.cursor.lateral);
    }
    if (kart.cursor.ribbon === world.track.main) {
      for (const h of world.hazards) dodge(h.s, h.lateral);
      for (const h of world.hammers) if (this.willBeStruck(h)) dodge(h.s, h.lateral, h.halfWidth + HAMMER_MARGIN);
    }
    for (const animal of world.animals.list) {
      if (animal.ribbon !== kart.cursor.ribbon) continue;
      if (animal.kind === 'groundhog' ? animal.mound > 0 : Math.abs(animal.lateral) < kart.cursor.ribbon.hw[kart.cursor.index] + COW.halfLength) {
        dodge(animal.s, lateralAfter(animal, this.aheadOf(animal.s) / Math.max(8, kart.speed)), animal.kind === 'cow' ? COW_WIDTH : GROUNDHOG_WIDTH);
      }
    }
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
    const { reach } = this;
    let ribbon = cursor.ribbon;
    let s = cursor.s + reach;

    if (ribbon !== track.main) {
      const current = track.branches[ribbon.id - 1];
      if (this.isStraying()) {
        s = cursor.mainS + reach;
        ribbon = track.main;
      } else if (s > ribbon.length) {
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
    const limitOn = (open: Uint8Array): number => Math.max(0.5, ribbon.hw[index] - (open[index] ? OPEN_EDGE_MARGIN : EDGE_MARGIN));
    ribbon.pointAt(s, clamp(ribbon.racingLine[index] + this.laneOffset, -limitOn(ribbon.leftOpen), limitOn(ribbon.rightOpen)), this.target);
  }

  private drive(input: KartInput, dt: number): void {
    const { kart, world, difficulty } = this;
    const wanted = Math.atan2(this.target.x - kart.x, this.target.z - kart.z);
    // 右轉為正，而右轉時 yaw 遞減
    const error = -wrapAngle(wanted - kart.moveYaw);
    if (this.recover(input, error, dt)) {
      this.drift.reset();
      return;
    }

    input.throttle = 1;
    input.brake = 0;
    input.steer = clamp(error * STEER_GAIN, -1, 1);
    input.drift = false;
    this.drift.update(input, wanted, dt, !this.isAtFork() && !this.gears.isActive);
    // 空中按下甩尾鍵可做特技
    if (!this.drift.isActive && kart.trickReady && !kart.tricked && world.rng.chance(difficulty.aiSkill * 0.12)) input.drift = true;

    const turnDemand = Math.abs(this.curvatureAhead()) * kart.speed;
    if (turnDemand > MAX_TURN_RATE && Math.abs(error) > 0.3 && kart.comet <= 0) input.throttle = 0;
    this.gears.pace(input);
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
    this.stuckTime = Math.abs(kart.speed) < STUCK_SPEED && !kart.stunned && !this.gears.isWaiting ? this.stuckTime + dt : 0;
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
    // 等齒輪時加速會抓錯時機
    if (this.gears.isWaiting) {
      input.useItem = false;
      return;
    }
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
