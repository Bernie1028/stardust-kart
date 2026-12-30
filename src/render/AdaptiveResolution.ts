const MIN_SCALE = 0.6;
const SLOW_FRAME = 1 / 48;
const FAST_FRAME = 1 / 57;
const INTERVAL = 1.5;
const SMOOTHING = 0.04;
/** 超過此長度多半是載入或切換分頁，不列入判斷。 */
const HITCH = 0.09;
const STEP_DOWN = 0.1;
const STEP_UP = 0.05;
/** 降低解析度後，影格時間至少要縮短這個比例才算有效。 */
const IMPROVEMENT = 0.05;
/** 比已接受的影格時間再慢這個比例，才重新嘗試降低。 */
const WORSENED = 1.1;
/** 比已接受的影格時間快這個比例，代表先前的限制已解除。 */
const RECOVERED = 0.85;

/** 調高後變慢時，隔這麼多次判斷（約一分鐘）才再嘗試調高。 */
const RAISE_COOLDOWN = 40;

interface Trial {
  readonly scale: number;
  readonly frame: number;
}

/**
 * 依影格時間調整內部解析度。
 * 省電模式等情況會把更新率鎖在 30fps，此時降低解析度沒有幫助，因此降級後若未變快就還原。
 */
export class AdaptiveResolution {
  private current = 1;
  private average = 0;
  private elapsed = 0;
  /** 觀察到最快的影格時間，近似於螢幕更新率。 */
  private best = Infinity;
  private accepted = 0;
  private trial: Trial | null = null;
  /** 上一次判斷剛調高解析度。 */
  private raised = false;
  private cooldown = 0;

  get scale(): number {
    return this.current;
  }

  reset(): void {
    this.current = 1;
    this.average = 0;
    this.elapsed = 0;
    this.best = Infinity;
    this.accepted = 0;
    this.trial = null;
    this.raised = false;
    this.cooldown = 0;
  }

  /** 每幀呼叫；回傳 true 代表解析度倍率已改變。 */
  update(dt: number): boolean {
    if (dt <= 0 || dt > HITCH) return false;
    this.average = this.average === 0 ? dt : this.average + (dt - this.average) * SMOOTHING;
    this.elapsed += dt;
    if (this.elapsed < INTERVAL) return false;
    this.elapsed = 0;
    const previous = this.current;
    this.evaluate();
    return this.current !== previous;
  }

  private evaluate(): void {
    const { average, trial } = this;
    this.best = Math.min(this.best, average);
    const wasRaised = this.raised;
    this.raised = false;
    this.cooldown = Math.max(0, this.cooldown - 1);
    if (trial && average > trial.frame * (1 - IMPROVEMENT)) {
      // 影格時間受螢幕同步影響會一次跳一級，可能要降好幾級才看得出改善，因此試到最低才放棄
      if (this.current > MIN_SCALE) this.lower(trial);
      else this.giveUp(trial);
      return;
    }
    this.trial = null;
    if (average < this.accepted * RECOVERED) this.accepted = 0;
    if (average > Math.max(SLOW_FRAME, this.accepted * WORSENED)) {
      if (wasRaised) {
        this.current -= STEP_UP;
        this.cooldown = RAISE_COOLDOWN;
        return;
      }
      if (this.current > MIN_SCALE) this.lower({ scale: this.current, frame: average });
    } else if (this.current < 1 && this.cooldown === 0 && average < Math.max(FAST_FRAME, this.best * (1 + IMPROVEMENT))) {
      this.current = Math.min(1, this.current + STEP_UP);
      this.raised = true;
    }
  }

  private lower(trial: Trial): void {
    this.trial = trial;
    this.current = Math.max(MIN_SCALE, this.current - STEP_DOWN);
  }

  private giveUp(trial: Trial): void {
    this.current = trial.scale;
    this.accepted = this.average;
    this.trial = null;
  }
}
