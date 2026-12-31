/** AudioContext 中與播放狀態有關的部分。 */
export interface Playback {
  /** iOS 另有標準型別未列出的 interrupted。 */
  readonly state: string;
  readonly currentTime: number;
  resume(): Promise<void>;
  suspend(): Promise<void>;
}

/** 以下時間皆為毫秒。 */
const RETRY_INTERVAL = 500;
const STALL_LIMIT = 1500;
/** 單次檢查最多累計的時間，避免畫面卡頓被誤認為音訊停住。 */
const MAX_TICK = 100;

/** 沒有使用者操作或裝置忙碌時瀏覽器會拒絕；下次檢查會再試。 */
const ignoreRejection = (): void => undefined;

/**
 * 讓聲音在該播放時持續播放。切換耳機、來電或系統通知都可能打斷音訊，
 * 瀏覽器不一定會自行恢復，因此定期檢查並重試。
 */
export class PlaybackKeeper {
  private isActive = true;
  /** 玩家操作前瀏覽器不允許播放，重試沒有意義。 */
  private hasPlayed = false;
  private lastTick: number;
  private lastTime = 0;
  private stalledFor = 0;
  private retryAt = 0;

  constructor(private readonly playback: Playback, private readonly now: () => number = () => performance.now()) {
    this.lastTick = now();
  }

  /** 由使用者操作觸發；重複呼叫無害。 */
  unlock(): void {
    if (this.isActive && this.playback.state !== 'running') this.resume();
  }

  /** 離開頁面時停止一切聲音並保留播放位置。 */
  setActive(active: boolean): void {
    this.isActive = active;
    if (active) this.resume();
    else this.silence();
  }

  /** 需定時呼叫。 */
  tick(): void {
    const now = this.now();
    const elapsed = Math.min(now - this.lastTick, MAX_TICK);
    this.lastTick = now;
    const { state, currentTime } = this.playback;
    const isRunning = state === 'running';
    const hasAdvanced = currentTime !== this.lastTime;
    this.lastTime = currentTime;
    if (isRunning && hasAdvanced) this.hasPlayed = true;
    this.stalledFor = isRunning && !hasAdvanced ? this.stalledFor + elapsed : 0;
    if (!this.isActive) {
      if (isRunning && now >= this.retryAt) this.silence();
      return;
    }
    if (!this.hasPlayed || state === 'closed') return;
    if (this.stalledFor >= STALL_LIMIT) this.restart();
    else if (!isRunning && now >= this.retryAt) this.resume();
  }

  /** 系統可能在離開頁面後又自行恢復播放，因此也需要重試。 */
  private silence(): void {
    this.retryAt = this.now() + RETRY_INTERVAL;
    this.playback.suspend().catch(ignoreRejection);
  }

  private resume(): void {
    this.retryAt = this.now() + RETRY_INTERVAL;
    this.playback.resume().catch(ignoreRejection);
  }

  /** 狀態仍是播放中但時間停住，需先暫停才能重新啟動。 */
  private restart(): void {
    this.stalledFor = 0;
    this.retryAt = this.now() + RETRY_INTERVAL;
    this.playback.suspend().then(() => {
      if (this.isActive) this.resume();
    }).catch(ignoreRejection);
  }
}
