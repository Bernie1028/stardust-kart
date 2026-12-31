import type { DifficultyDef } from '../../data/types';
import { clamp, loopDelta } from '../../core/math';
import type { Kart, KartInput } from '../kart/Kart';
import { GEAR_HALF_THICKNESS, isGearSolid, type GearGate } from '../race/gearGate';
import type { RaceWorld } from '../race/RaceWorld';

/** 開始留意齒輪的距離。 */
const WATCH_RANGE = 105;
/** 離決定起跳的位置多近才減速；太早減速會浪費時間。 */
const HOLD_RANGE = 40;
const LANE_STEP = 1.5;
/** 只選路面中段的路線：貼邊起跳容易偏出窗口。 */
const LANE_LIMIT = 4.5;
/** 每前進 1 公尺約可橫移的距離。 */
const SHIFT_RATE = 0.3;
const DELAY_STEP = 0.25;
const MAX_DELAY = 4;
/** 由開始助跑到抵達齒輪的秒數：靜止起步的時間，以及每 1 公尺／秒初速縮短的時間。加速板會把車速拉近，所以差異不大。 */
const RUN_TIME = 1.38;
const RUN_TIME_PER_SPEED = 0.0088;
/** 齒輪前後兩面經過車身的時間，加上走線誤差。 */
const PASS_TIME = 0.2;
/** 飛行中經過齒輪時離判定基準點的高度。 */
const FLIGHT_HEIGHT = 4;
const MIN_APPROACH = 7;
/** 停等時與助跑起點的間距。 */
const STOP_MARGIN = 1.5;

interface GearPlan {
  readonly lane: number;
  /** 需要比現在的速度晚多少秒抵達。 */
  readonly delay: number;
  /** 離決定起跳的位置還有多遠；負值代表已經開始助跑。 */
  readonly room: number;
}

/** 估計抵達齒輪的時間，選一條屆時會打開的路線；都不行就在助跑前放慢，等下一個窗口。 */
export class GearPlanner {
  private plan: GearPlan | null = null;

  constructor(private readonly kart: Kart, private readonly world: RaceWorld, private readonly difficulty: DifficultyDef) {}

  get isActive(): boolean {
    return this.plan !== null;
  }

  /** 正在減速或停等，不該被當成卡住。 */
  get isWaiting(): boolean {
    return this.plan !== null && this.plan.room < HOLD_RANGE && this.plan.room > -1 && this.plan.delay > 0;
  }

  /** 回傳應採用的橫向位置；附近沒有齒輪時維持 wanted。 */
  chooseLane(wanted: number): number {
    this.plan = this.createPlan(wanted);
    return this.plan?.lane ?? wanted;
  }

  /** 依計畫控制油門與煞車。 */
  pace(input: KartInput): void {
    if (!this.plan || !this.isWaiting) return;
    const { delay } = this.plan;
    const room = Math.max(0, this.plan.room - STOP_MARGIN);
    const speed = Math.max(0, this.kart.speed);
    const target = room / (room / Math.max(MIN_APPROACH, speed) + delay);
    if (room > 0 && speed <= target) return;
    input.throttle = 0;
    input.brake = speed > target + 1.5 ? 1 : 0;
    input.drift = false;
    // 煞車在靜止時會變成倒車
    if (speed < 0.5) input.brake = 0;
  }

  private createPlan(wanted: number): GearPlan | null {
    const { kart, world } = this;
    if (kart.cursor.ribbon !== world.track.main || kart.comet > 0) return null;
    for (const gear of world.gearGates) {
      const ahead = loopDelta(kart.cursor.s, gear.s, world.track.length);
      if (ahead < -GEAR_HALF_THICKNESS || ahead > WATCH_RANGE) continue;
      const room = ahead - gear.runUp;
      // 開始助跑後不再改變主意，飛行中也維持同一條路線
      if (room < 0 && this.plan) return { ...this.plan, delay: 0, room };
      for (let delay = 0; delay <= MAX_DELAY; delay += DELAY_STEP) {
        const lane = this.openLane(gear, ahead, delay, wanted);
        if (lane !== null) return { lane, delay, room };
      }
      return { lane: wanted, delay: MAX_DELAY, room };
    }
    return null;
  }

  /** 抵達時會打開、又來得及移過去的路線中，最接近 wanted 的一條。 */
  private openLane(gear: GearGate, ahead: number, delay: number, wanted: number): number | null {
    const { kart, world, difficulty } = this;
    const { lateral } = kart.cursor;
    const pace = Math.max(MIN_APPROACH, kart.speed);
    const run = (RUN_TIME - RUN_TIME_PER_SPEED * Math.max(0, kart.speed)) * clamp(ahead / gear.runUp, 0, 1);
    const arrival = world.time + Math.max(0, ahead - gear.runUp) / pace + run + delay;
    // 技術越好的對手抓的時間餘裕越足
    const slack = PASS_TIME + difficulty.aiSkill * 0.15;
    const isOpen = (lane: number): boolean => [-slack, -slack / 2, 0, slack / 2, slack].every((t) => !isGearSolid(gear, arrival + t, lane, FLIGHT_HEIGHT));
    let best: number | null = null;
    for (let lane = -LANE_LIMIT; lane <= LANE_LIMIT; lane += LANE_STEP) {
      if (Math.abs(lane - lateral) > ahead * SHIFT_RATE || !isOpen(lane)) continue;
      if (best === null || Math.abs(lane - wanted) < Math.abs(best - wanted)) best = lane;
    }
    return best;
  }
}
