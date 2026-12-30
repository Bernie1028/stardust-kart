import type { Kart } from '../sim/kart/Kart';
import { TUNING } from '../sim/kart/tuning';
import type { RaceWorld } from '../sim/race/RaceWorld';

export const LESSONS = ['drift', 'item'] as const;
export type LessonId = (typeof LESSONS)[number];
/** 每項操作已成功的次數。 */
export type LessonProgress = Readonly<Record<LessonId, number>>;
export type PromptId = 'throttle' | 'drift' | 'charge' | 'release' | 'item';

export interface RaceStats {
  readonly driftBoosts: number;
  readonly itemsUsed: number;
}

/** 成功這麼多次就算學會，之後不再提示。 */
export const LESSON_GOAL = 2;
export const NO_PROGRESS: LessonProgress = { drift: 0, item: 0 };

/** 值得甩尾的彎道；更緩的彎直接轉向即可。 */
const CORNER_CURVATURE = 0.013;
/** 往前查看的取樣點範圍，讓提示在入彎前出現。 */
const LOOK_AHEAD = { from: 4, to: 18, step: 2 } as const;
/** 提示至少停留的時間，避免一閃而過。 */
const HOLD_TIME = 1.6;
const IDLE_TIME = 1.5;
const IDLE_SPEED = 4;

/** 比賽中的新手教學：在用得到的當下提示操作，學會後就不再出現。同時統計玩家的操作供賽後建議使用。 */
export class Coach {
  private progress: LessonProgress;
  private current: PromptId | null = null;
  private shownFor = 0;
  private idle = 0;
  private tally: RaceStats = { driftBoosts: 0, itemsUsed: 0 };
  private readonly offs: readonly (() => unknown)[];

  constructor(private readonly world: RaceWorld, private readonly player: Kart, progress: LessonProgress, private readonly onProgress: (progress: LessonProgress) => void) {
    this.progress = progress;
    this.offs = [
      world.events.on('boost', (e) => {
        if (e.kart !== player.id || e.kind !== 'drift') return;
        this.tally = { ...this.tally, driftBoosts: this.tally.driftBoosts + 1 };
        this.succeed('drift');
      }),
      world.events.on('itemUse', (e) => {
        if (e.kart !== player.id) return;
        this.tally = { ...this.tally, itemsUsed: this.tally.itemsUsed + 1 };
        this.succeed('item');
      }),
    ];
  }

  get prompt(): PromptId | null {
    return this.current;
  }

  get stats(): RaceStats {
    return this.tally;
  }

  update(dt: number): void {
    this.shownFor += dt;
    this.idle = this.player.speed < IDLE_SPEED && !this.player.stunned && this.world.phase === 'racing' ? this.idle + dt : 0;
    const wanted = this.choose();
    if (wanted === this.current) return;
    // 小跳到落地之間還沒開始甩尾，此時不能換成別的提示
    const lingering = (wanted === null || wanted === 'item') && this.current === 'drift' && !this.isLearned('drift') && this.shownFor < HOLD_TIME;
    if (lingering && !this.player.finished) return;
    this.current = wanted;
    this.shownFor = 0;
  }

  dispose(): void {
    this.offs.forEach((off) => off());
  }

  private choose(): PromptId | null {
    const { player, world } = this;
    if (world.phase !== 'racing' || player.finished || player.stunned || player.falling) return null;
    if (this.idle > IDLE_TIME) return 'throttle';
    if (!this.isLearned('drift')) {
      if (player.driftDir !== 0) return player.driftTier > 0 ? 'release' : 'charge';
      if (player.speed > TUNING.driftMinSpeed && this.cornerAhead()) return 'drift';
    }
    return !this.isLearned('item') && player.items.length > 0 ? 'item' : null;
  }

  private cornerAhead(): boolean {
    const { ribbon, index } = this.player.cursor;
    for (let i = LOOK_AHEAD.from; i <= LOOK_AHEAD.to; i += LOOK_AHEAD.step) {
      if (Math.abs(ribbon.curvature[ribbon.wrapIndex(index + i)]) > CORNER_CURVATURE) return true;
    }
    return false;
  }

  private isLearned(lesson: LessonId): boolean {
    return this.progress[lesson] >= LESSON_GOAL;
  }

  private succeed(lesson: LessonId): void {
    if (this.isLearned(lesson)) return;
    this.progress = { ...this.progress, [lesson]: this.progress[lesson] + 1 };
    this.onProgress(this.progress);
  }
}
