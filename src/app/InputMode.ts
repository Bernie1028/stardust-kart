export type InputSource = 'touch' | 'keyboard' | 'gamepad';

export interface TouchDetection {
  /** 主要指標是手指（手機、平板）。 */
  readonly coarse: boolean;
  /** 網址帶有 ?touch=1，一律顯示觸控介面，供桌面瀏覽器檢視。 */
  readonly forced: boolean;
}

export const detectTouch = (search: string, coarse: boolean): TouchDetection => ({
  coarse, forced: new URLSearchParams(search).get('touch') === '1',
});

/** 目前該顯示觸控介面還是鍵盤 / 手把介面，由最後使用的輸入裝置決定。 */
export class InputMode {
  readonly isTouchDevice: boolean;
  private touch: boolean;
  private readonly forced: boolean;
  private readonly listeners = new Set<(touch: boolean) => void>();

  constructor(detection: TouchDetection = { coarse: false, forced: false }) {
    this.isTouchDevice = detection.coarse;
    this.forced = detection.forced;
    this.touch = detection.coarse || detection.forced;
  }

  get isTouch(): boolean {
    return this.touch;
  }

  report(source: InputSource): void {
    const touch = this.forced || source === 'touch';
    if (touch === this.touch) return;
    this.touch = touch;
    this.listeners.forEach((listener) => listener(touch));
  }

  onChange(listener: (touch: boolean) => void): void {
    this.listeners.add(listener);
  }
}
