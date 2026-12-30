import type { InputManager, MenuAction } from '../app/InputManager';

export interface Screen {
  readonly root: HTMLElement;
  /** 返回鍵的行為；沒有則忽略。 */
  onBack?(): void;
  /** 攔截動作；回傳 true 代表已處理。 */
  onAction?(action: MenuAction): boolean;
  dispose?(): void;
  /** 顯示後多久內不接受確定鍵，避免比賽中的按鍵直接關掉結算畫面。 */
  readonly confirmDelayMs?: number;
}

export interface UiSounds {
  move(): void;
  confirm(): void;
  back(): void;
}

const centerOf = (el: Element): { x: number; y: number } => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/** 可聚焦且目前看得見的項目（部分按鈕只在觸控時顯示）。 */
const navItems = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>('[data-nav]')].filter((el) => el.offsetParent !== null);

/** 管理目前的選單畫面，並讓鍵盤 / 手把能在任何版面上依空間方向移動焦點。 */
export class UiManager {
  private screen: Screen | null = null;
  private shownAt = 0;

  constructor(private readonly host: HTMLElement, private readonly input: InputManager, private readonly sounds: UiSounds) {
    input.onMenu((action) => {
      const open = this.isOpen;
      this.handle(action);
      return open;
    });
    // 鍵盤與手把的確定音在 handle 播放；detail 為 0 代表由程式觸發的點擊
    host.addEventListener('click', (event) => {
      const target = (event.target as Element).closest('button[data-nav]');
      if (!target || event.detail === 0) return;
      if (target.classList.contains('back-btn')) this.sounds.back();
      else this.sounds.confirm();
    });
    host.addEventListener('pointerover', (event) => {
      // 手指沒有懸停；觸控時由點按決定，不移動焦點
      if (event.pointerType === 'touch') return;
      const target = (event.target as Element).closest<HTMLElement>('[data-nav]');
      if (target && target !== document.activeElement) target.focus({ preventScroll: true });
    });
  }

  show(screen: Screen | null): void {
    this.screen?.dispose?.();
    this.screen?.root.remove();
    this.screen = screen;
    this.shownAt = performance.now();
    if (!screen) return;
    this.host.append(screen.root);
    // 觸控時預先聚焦會讓第一個按鈕看起來已被選取
    if (!this.input.mode.isTouch) this.focusFirst();
  }

  /** 聚焦預設項目，讓鍵盤與手把可以直接操作。 */
  focusFirst(): void {
    if (!this.screen) return;
    const items = navItems(this.screen.root);
    (items.find((el) => 'autofocus' in el.dataset) ?? items[0])?.focus({ preventScroll: true });
  }

  get isOpen(): boolean {
    return this.screen !== null;
  }

  private handle(action: MenuAction): void {
    const { screen } = this;
    if (!screen || screen.onAction?.(action)) return;
    if (action === 'back') {
      if (!screen.onBack) return;
      this.sounds.back();
      screen.onBack();
      return;
    }
    if (action === 'confirm') {
      if (performance.now() - this.shownAt < (screen.confirmDelayMs ?? 0)) return;
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement) || !screen.root.contains(focused)) return;
      this.sounds.confirm();
      focused.click();
      return;
    }
    if (action !== 'pause') this.move(action, screen.root);
  }

  private move(direction: 'up' | 'down' | 'left' | 'right', root: HTMLElement): void {
    const focused = document.activeElement;
    // 滑桿的左右鍵用來調整數值
    if (focused instanceof HTMLInputElement && focused.type === 'range' && (direction === 'left' || direction === 'right')) {
      if (direction === 'left') focused.stepDown();
      else focused.stepUp();
      focused.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const items = navItems(root);
    if (!(focused instanceof HTMLElement) || !items.includes(focused)) {
      items[0]?.focus();
      return;
    }
    const from = centerOf(focused);
    const axis = direction === 'left' || direction === 'right' ? 'x' : 'y';
    const sign = direction === 'right' || direction === 'down' ? 1 : -1;
    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    for (const item of items) {
      if (item === focused) continue;
      const to = centerOf(item);
      const along = (to[axis] - from[axis]) * sign;
      if (along < 4) continue;
      const across = Math.abs(axis === 'x' ? to.y - from.y : to.x - from.x);
      const score = along + across * 2.4;
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }
    if (!best) return;
    best.focus();
    this.sounds.move();
  }
}
