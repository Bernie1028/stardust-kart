import type { Settings } from '../app/SaveData';
import { knobPosition, STICK_REACH, type TouchControl, type TouchInput } from '../app/TouchInput';
import { ITEMS } from '../data/items';
import type { IconSet } from '../render/IconStudio';
import type { Kart } from '../sim/kart/Kart';
import { h, icon } from './dom';
import { slotView } from './itemSlot';

/** 集氣每升一階的震動長度（毫秒）。 */
const TIER_VIBRATION = 12;

const holdButton = (control: TouchControl, className: string, label: string, ...children: Node[]): HTMLElement =>
  h('button', { class: `touch-btn ${className}`, attrs: { type: 'button', tabindex: '-1', 'aria-label': label }, data: { control } }, ...children);

/** 比賽中的觸控介面：把手指事件寫入 TouchInput，並依狀態更新按鈕外觀。 */
export class TouchControls {
  readonly root: HTMLElement;
  private readonly zone = h('div', { class: 'touch-zone', data: { control: 'steer' } });
  private readonly knob = h('i', { class: 'touch-knob' });
  private readonly stick = h('div', { class: 'touch-stick', attrs: { 'aria-hidden': 'true' } }, this.knob);
  private readonly driftLabel = h('strong');
  private readonly driftNote = h('small');
  private readonly drift = holdButton('drift', 'touch-drift', '甩尾', this.driftLabel, this.driftNote);
  private readonly brake = holdButton('brake', 'touch-brake', '煞車、倒車', h('strong', {}, '煞車'));
  private readonly itemIcon = icon('', 'touch-item-icon');
  private readonly itemUses = h('b');
  private readonly nextIcon = icon('', 'touch-item-next');
  private readonly backLabel = h('span', { class: 'touch-item-back' });
  private readonly item = holdButton('item', 'touch-item', '使用道具', h('span', { class: 'touch-item-empty' }, '道具'), this.itemIcon, this.itemUses, this.nextIcon, this.backLabel);
  private readonly cache = new Map<string, string>();
  private readonly calmMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private tier = 0;
  private active = false;

  constructor(private readonly touch: TouchInput, private readonly icons: IconSet, private readonly onPause: () => void) {
    const pause = this.tapButton('touch-pause', '暫停', h('i', { attrs: { 'aria-hidden': 'true' } }), () => this.onPause());
    const close = this.tapButton('touch-hint-close', '關閉提示', h('span', { attrs: { 'aria-hidden': 'true' } }, '✕'), () => hint.remove());
    const hint = h('div', { class: 'touch-hint', attrs: { role: 'status' } }, h('span', {}, '橫放手機，視野更寬'), close);
    this.root = h('div', { class: 'touch', attrs: { role: 'group', 'aria-label': '觸控操作' } },
      this.zone, this.stick, h('div', { class: 'touch-cluster' }, this.drift, this.brake, this.item), pause, hint);
    this.bind();
  }

  configure({ steerSensitivity, swapHands }: Settings): void {
    this.touch.reach = STICK_REACH[steerSensitivity];
    this.root.style.setProperty('--reach', `${this.touch.reach}px`);
    this.root.classList.toggle('is-swapped', swapHands);
  }

  /** 每幀更新；傳入 null 代表目前不是可操作的比賽畫面。 */
  update(kart: Kart | null): void {
    this.setActive(kart !== null);
    if (!kart) return;
    this.updateStick();
    this.updateButtons(kart);
    this.updateItem(kart);
  }

  private setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    this.root.classList.toggle('is-active', active);
    // 介面消失後收不到放開事件，先全部放開
    this.touch.releaseAll();
    this.tier = 0;
  }

  // ── 手指事件 ────────────────────────────────────────────

  private bind(): void {
    const { root, touch } = this;
    root.addEventListener('pointerdown', (event) => this.onDown(event));
    // 監聽 window，手指滑出按鈕或擷取失敗時仍收得到放開事件
    window.addEventListener('pointermove', (event) => touch.move(event.pointerId, event.clientX, event.clientY));
    window.addEventListener('pointerup', (event) => touch.release(event.pointerId));
    window.addEventListener('pointercancel', (event) => touch.cancel(event.pointerId));
    root.addEventListener('lostpointercapture', (event) => touch.cancel(event.pointerId));
    // 阻止長按選字、放大鏡，以及放開後補發的 click 點到剛出現的選單
    root.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });
  }

  private onDown(event: PointerEvent): void {
    const target = (event.target as Element).closest<HTMLElement>('[data-control]');
    if (!target || event.button !== 0) return;
    this.capture(target, event.pointerId);
    this.touch.press(event.pointerId, target.dataset.control as TouchControl, event.clientX, event.clientY, { left: 0, right: window.innerWidth });
  }

  private capture(target: HTMLElement, pointerId: number): void {
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // 指標在事件送達前就已結束；window 上的監聽仍會負責放開
    }
  }

  /** 按住方向時瀏覽器不會為第二隻手指產生 click，因此單次按鈕也使用指標事件。 */
  private tapButton(className: string, label: string, content: Node, run: () => void): HTMLElement {
    const node = h('button', { class: className, attrs: { type: 'button', 'aria-label': label } }, content);
    node.addEventListener('pointerup', run);
    // detail 為 0 代表由輔助科技或鍵盤觸發，沒有指標事件
    node.addEventListener('click', (event) => event.detail === 0 && run());
    return node;
  }

  // ── 外觀 ────────────────────────────────────────────────

  private updateStick(): void {
    const { stick, reach } = this.touch;
    this.stick.classList.toggle('is-held', stick !== null);
    if (!this.changed('stick', stick ? `${stick.x},${stick.y},${stick.offset},${stick.offsetY}` : '')) return;
    this.stick.style.left = stick ? `${stick.x}px` : '';
    this.stick.style.top = stick ? `${stick.y}px` : '';
    const knob = stick && knobPosition(stick.offset, stick.offsetY, reach);
    this.knob.style.transform = knob ? `translate(${knob.x}px, ${knob.y}px)` : '';
  }

  private updateButtons(kart: Kart): void {
    const { touch } = this;
    const launching = touch.isLaunching;
    if (this.changed('launching', String(launching))) {
      this.drift.classList.toggle('is-launch', launching);
      this.drift.setAttribute('aria-label', launching ? '起跑油門' : '甩尾');
      this.driftLabel.textContent = launching ? '起跑' : '甩尾';
      this.driftNote.textContent = launching ? '「1」後按住' : '';
    }
    this.drift.classList.toggle('is-pressed', touch.isHeld('drift') || touch.isHeld('launch'));
    this.brake.classList.toggle('is-pressed', touch.isHeld('brake'));
    this.item.classList.toggle('is-pressed', touch.isHeld('item'));
    const tier = kart.driftDir === 0 ? 0 : kart.driftTier;
    if (tier > this.tier) this.vibrate(TIER_VIBRATION * tier);
    this.tier = tier;
    if (this.changed('tier', String(tier))) this.drift.dataset.tier = String(tier);
  }

  private updateItem(kart: Kart): void {
    const current = slotView(kart, 0);
    if (this.changed('item', `${current.id}${current.held}`)) {
      this.showIcon(this.itemIcon, current.id && this.icons.items[current.id]);
      this.item.classList.toggle('is-filled', current.held);
      this.item.setAttribute('aria-label', current.held && current.id ? `使用道具：${ITEMS[current.id].name}` : '使用道具');
    }
    if (this.changed('uses', current.uses)) this.itemUses.textContent = current.uses;
    const next = slotView(kart, 1);
    if (this.changed('next', String(next.id))) this.showIcon(this.nextIcon, next.id && this.icons.items[next.id]);
    const aiming = this.touch.aimingBack;
    this.item.classList.toggle('is-aiming-back', aiming);
    if (this.changed('back', String(aiming))) this.backLabel.textContent = aiming ? '放開往後丟' : '↓ 往後丟';
  }

  private showIcon(image: HTMLImageElement, source: string | null): void {
    image.classList.toggle('is-shown', source !== null);
    if (source) image.src = source;
  }

  private vibrate(duration: number): void {
    // iOS 沒有震動 API
    if (!this.calmMotion.matches) navigator.vibrate?.(duration);
  }

  private changed(key: string, value: string): boolean {
    if (this.cache.get(key) === value) return false;
    this.cache.set(key, value);
    return true;
  }
}
