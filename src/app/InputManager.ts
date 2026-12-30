import { clamp } from '../core/math';
import type { KartInput } from '../sim/kart/Kart';
import { InputMode } from './InputMode';
import { TouchInput } from './TouchInput';

export type MenuAction = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'pause';

const KEYS = {
  throttle: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  drift: ['Space', 'ShiftLeft', 'ShiftRight'], item: ['KeyE', 'KeyX', 'Enter'], lookBack: ['KeyQ', 'KeyC'],
} as const;

const MENU_KEYS: Readonly<Record<string, MenuAction>> = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Enter: 'confirm', Space: 'confirm', Escape: 'back', Backspace: 'back', KeyP: 'pause',
};

const GAME_CODES: ReadonlySet<string> = new Set([...Object.values(KEYS).flat(), ...Object.keys(MENU_KEYS), 'Tab']);

/** 標準手把配置的按鍵編號。 */
const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, start: 9, up: 12, down: 13, left: 14, right: 15 } as const;
/** 選單動作與對應按鍵；類比搖桿另外判斷。 */
const PAD_MENU: readonly (readonly [MenuAction, number])[] = [
  ['pause', PAD.start], ['confirm', PAD.a], ['back', PAD.b], ['up', PAD.up], ['down', PAD.down], ['left', PAD.left], ['right', PAD.right],
];
const DIRECTIONS: readonly MenuAction[] = ['up', 'down', 'left', 'right'];

/** 回傳 true 代表已處理，後面的訂閱者不會再收到。 */
export type MenuHandler = (action: MenuAction) => boolean;

const STICK_DEADZONE = 0.16;
const MENU_STICK = 0.6;
const REPEAT_DELAY = 0.32;

/** 搖桿的輕微飄移不算使用中，否則會一直關掉觸控介面。 */
const isPadActive = (pad: Gamepad): boolean => pad.buttons.some((b) => b.pressed) || pad.axes.some((v) => Math.abs(v) > MENU_STICK);

/** 把鍵盤、手把與觸控整合成遊戲輸入與選單動作。 */
export class InputManager {
  /** 鍵盤與手把的自動油門設定；觸控一律自動加速，與此無關。 */
  autoAccelerate = false;
  readonly touch = new TouchInput();
  private readonly held = new Set<string>();
  private itemQueued = false;
  private padItemHeld = false;
  private padMenuHeld: ReadonlySet<MenuAction> = new Set();
  private padRepeat = 0;
  private readonly menuHandlers = new Set<MenuHandler>();

  constructor(readonly mode = new InputMode()) {
    window.addEventListener('keydown', (event) => this.onKeyDown(event));
    window.addEventListener('keyup', (event) => this.held.delete(event.code));
    window.addEventListener('blur', () => {
      this.held.clear();
      this.touch.releaseAll();
    });
    // 手指離開後才切換介面，避免版面在點按途中移動而點錯
    const onTouchEnd = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') this.mode.report('touch');
    };
    window.addEventListener('pointerup', onTouchEnd);
    window.addEventListener('pointercancel', onTouchEnd);
  }

  onMenu(handler: MenuHandler): () => void {
    this.menuHandlers.add(handler);
    return () => this.menuHandlers.delete(handler);
  }

  /** 目前連接的標準手把。 */
  get gamepad(): Gamepad | null {
    return this.pad();
  }

  get lookBack(): boolean {
    return this.any(KEYS.lookBack) || this.pad()?.buttons[PAD.y]?.pressed === true || this.touch.lookBack;
  }

  /** 填入本步的車輛操作。道具為單次觸發；倒數期間不套用自動油門，否則會被判定為熄火。 */
  sample(out: KartInput, allowAutoThrottle: boolean): void {
    const touch = this.touch.sample(!allowAutoThrottle);
    const pad = this.pad();
    const button = (i: number): number => pad?.buttons[i]?.value ?? 0;
    const axis = pad?.axes[0] ?? 0;
    const stick = Math.abs(axis) > STICK_DEADZONE ? Math.sign(axis) * ((Math.abs(axis) - STICK_DEADZONE) / (1 - STICK_DEADZONE)) : 0;
    const digital = (this.any(KEYS.right) || button(PAD.right) ? 1 : 0) - (this.any(KEYS.left) || button(PAD.left) ? 1 : 0);
    out.steer = clamp(digital + stick + touch.steer, -1, 1);
    out.brake = Math.max(this.any(KEYS.brake) ? 1 : 0, button(PAD.lt), button(PAD.b), touch.brake ? 1 : 0);
    const throttle = Math.max(this.any(KEYS.throttle) ? 1 : 0, button(PAD.rt), button(PAD.a), touch.launch && !allowAutoThrottle ? 1 : 0);
    const auto = (this.autoAccelerate || this.mode.isTouch) && allowAutoThrottle && out.brake < 0.1;
    out.throttle = auto ? 1 : throttle;
    out.drift = this.any(KEYS.drift) || button(PAD.rb) > 0.4 || touch.drift;

    const padItem = button(PAD.x) > 0.4 || button(PAD.lb) > 0.4;
    if (padItem && !this.padItemHeld) this.itemQueued = true;
    this.padItemHeld = padItem;
    out.useItem = this.itemQueued || touch.item !== null;
    this.itemQueued = false;
    out.aimBack = out.brake > 0.4 || this.lookBack || touch.item === 'back';
  }

  /** 每幀輪詢手把的選單操作（瀏覽器沒有手把事件）。 */
  pollMenu(dt: number): void {
    const pad = this.pad();
    if (!pad) return;
    if (isPadActive(pad)) this.mode.report('gamepad');
    const previous = this.padMenuHeld;
    this.padMenuHeld = this.padMenuActions(pad);
    // 每個按鍵各自判斷「剛按下」，按住油門時放開其他鍵不會誤觸
    const pressed = [...this.padMenuHeld].filter((action) => !previous.has(action));
    if (pressed.length > 0) {
      this.padRepeat = REPEAT_DELAY;
      this.emit(pressed[0]);
      return;
    }
    const direction = DIRECTIONS.find((action) => this.padMenuHeld.has(action));
    if (!direction) return;
    this.padRepeat -= dt;
    if (this.padRepeat > 0) return;
    this.padRepeat = REPEAT_DELAY / 2;
    this.emit(direction);
  }

  clearQueued(): void {
    this.itemQueued = false;
    this.touch.releaseAll();
  }

  private onKeyDown(event: KeyboardEvent): void {
    const typing = event.target instanceof HTMLInputElement && event.target.type !== 'range';
    if (typing || event.metaKey || event.ctrlKey) return;
    // 手機的音量鍵也會送出 keydown，只有遊戲會用到的按鍵才切換介面
    if (GAME_CODES.has(event.code)) this.mode.report('keyboard');
    if (event.code in MENU_KEYS || KEYS.drift.includes(event.code as 'Space')) event.preventDefault();
    if (!event.repeat && KEYS.item.includes(event.code as 'KeyE')) this.itemQueued = true;
    this.held.add(event.code);
    const action = MENU_KEYS[event.code];
    const repeatable = action !== 'confirm' && action !== 'back' && action !== 'pause';
    if (action && (!event.repeat || repeatable)) this.emit(action);
  }

  private emit(action: MenuAction): void {
    for (const handler of [...this.menuHandlers]) if (handler(action)) return;
  }

  private any(codes: readonly string[]): boolean {
    return codes.some((code) => this.held.has(code));
  }

  private pad(): Gamepad | null {
    return navigator.getGamepads?.().find((pad) => pad?.connected && pad.mapping === 'standard') ?? null;
  }

  private padMenuActions(pad: Gamepad): ReadonlySet<MenuAction> {
    const held = new Set(PAD_MENU.filter(([, i]) => pad.buttons[i]?.pressed).map(([action]) => action));
    const [x = 0, y = 0] = pad.axes;
    if (y < -MENU_STICK) held.add('up');
    if (y > MENU_STICK) held.add('down');
    if (x < -MENU_STICK) held.add('left');
    if (x > MENU_STICK) held.add('right');
    return held;
  }
}
