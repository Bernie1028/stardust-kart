export const SIM_DT = 1 / 60;
const MAX_FRAME_TIME = 0.1;

export interface LoopCallbacks {
  /** 固定步長的模擬更新。 */
  step(dt: number): void;
  /** 每個畫面更新一次；alpha 為兩次模擬之間的內插比例。 */
  render(alpha: number, frameDt: number): void;
  /** 更新途中發生例外。迴圈會先停止，否則同一個錯誤會每幀重複且畫面凍結。 */
  onError(error: unknown): void;
}

/** 固定步長主迴圈：物理與螢幕更新率脫鉤，60 / 120 / 144Hz 手感一致。 */
export class FixedLoop {
  private accumulator = 0;
  private lastTime = 0;
  private handle = 0;

  constructor(private readonly callbacks: LoopCallbacks) {}

  /** 重複呼叫不會產生第二個迴圈。 */
  start(): void {
    this.stop();
    this.lastTime = performance.now();
    const tick = (now: number): void => {
      this.handle = requestAnimationFrame(tick);
      try {
        this.advance((now - this.lastTime) / 1000);
      } catch (error) {
        this.stop();
        this.callbacks.onError(error);
      }
      this.lastTime = now;
    };
    this.handle = requestAnimationFrame(tick);
  }

  stop(): void {
    cancelAnimationFrame(this.handle);
  }

  /** 推進一段時間；獨立成方法以便測試與除錯工具手動驅動。 */
  advance(elapsed: number): void {
    const frameDt = Math.min(Math.max(elapsed, 0), MAX_FRAME_TIME);
    this.accumulator += frameDt;
    while (this.accumulator >= SIM_DT) {
      this.callbacks.step(SIM_DT);
      this.accumulator -= SIM_DT;
    }
    this.callbacks.render(this.accumulator / SIM_DT, frameDt);
  }
}
