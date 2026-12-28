import { clamp } from '../core/math';

/** 畫面上可按住的觸控區。 */
export type TouchControl = 'steer' | 'drift' | 'item' | 'brake';
/** 倒數時甩尾鈕的角色是起跑油門，按下當時決定，放開前不會改變。 */
type ContactRole = TouchControl | 'launch';

export type SteerSensitivity = 'low' | 'medium' | 'high';

/** 從中心滑到滿舵所需的距離（CSS px），越短越靈敏。 */
export const STICK_REACH: Readonly<Record<SteerSensitivity, number>> = { low: 84, medium: 64, high: 46 };

const DEADZONE = 0.1;
/** 大於 1 時中心附近較柔和，方便直線微調。 */
const RESPONSE = 1.25;
/** 按在螢幕邊緣時，行程至少保留的距離與離邊緣的空隙。 */
const MIN_REACH = 28;
const EDGE_MARGIN = 12;
/** 道具鈕往下滑超過此距離視為往後丟。 */
const BACK_SWIPE = 26;
/** 往下滑並停留這麼多步才切換後視，避免快速下滑時鏡頭閃動。 */
const LOOK_BACK_STEPS = 15;

interface Contact {
  readonly role: ContactRole;
  /** 方向為搖桿中心，其他為按下的位置。 */
  readonly originX: number;
  readonly originY: number;
  readonly x: number;
  readonly y: number;
}

export interface ScreenEdges {
  readonly left: number;
  readonly right: number;
}

export interface TouchSample {
  readonly steer: number;
  readonly brake: boolean;
  readonly drift: boolean;
  readonly launch: boolean;
  readonly item: 'forward' | 'back' | null;
}

/** 滑動距離轉換成 -1 到 1 的方向：先扣除死區，再套用反應曲線。 */
export const steerFromOffset = (offset: number, reach: number): number => {
  const ratio = clamp(Math.abs(offset) / reach, 0, 1);
  if (ratio <= DEADZONE) return 0;
  return Math.sign(offset) * ((ratio - DEADZONE) / (1 - DEADZONE)) ** RESPONSE;
};

/** 旋鈕在圓形底座內的位置。水平位移如實呈現轉向量，只縮減垂直位移。 */
export const knobPosition = (dx: number, dy: number, reach: number): { readonly x: number; readonly y: number } => {
  const x = clamp(dx, -reach, reach);
  const limit = Math.sqrt(reach * reach - x * x);
  return { x, y: clamp(dy, -limit, limit) };
};

/** 觸控狀態。不接觸 DOM，由 TouchControls 寫入、InputManager 讀取。 */
export class TouchInput {
  reach = STICK_REACH.medium;
  private readonly contacts = new Map<number, Contact>();
  private edges: ScreenEdges = { left: -Infinity, right: Infinity };
  private launching = false;
  private driftTapped = false;
  private thrown: TouchSample['item'] = null;
  private backSteps = 0;

  press(id: number, control: TouchControl, x: number, y: number, edges?: ScreenEdges): void {
    if (control === 'steer') {
      // 以最新的手指為準，就算瀏覽器漏送放開事件也不會卡住
      this.releaseRole('steer');
      if (edges) this.edges = edges;
    }
    const role = control === 'drift' && this.launching ? 'launch' : control;
    if (role === 'drift') this.driftTapped = true;
    this.contacts.set(id, { role, originX: x, originY: y, x, y });
  }

  move(id: number, x: number, y: number): void {
    const contact = this.contacts.get(id);
    if (!contact) return;
    this.contacts.set(id, { ...contact, x, y, originX: contact.role === 'steer' ? this.follow(contact.originX, x) : contact.originX });
  }

  /** 手指正常離開；道具在此時丟出。 */
  release(id: number): void {
    if (this.contacts.get(id)?.role === 'item') this.thrown = this.aimingBack ? 'back' : 'forward';
    this.cancel(id);
  }

  /** 觸控被系統中斷，只放開、不觸發動作。 */
  cancel(id: number): void {
    this.contacts.delete(id);
    if (!this.aimingBack) this.backSteps = 0;
  }

  releaseAll(): void {
    this.contacts.clear();
    this.driftTapped = false;
    this.thrown = null;
    this.backSteps = 0;
  }

  /** 每個模擬步取樣一次；輕點與道具只會回報一次。 */
  sample(countdown: boolean): TouchSample {
    this.launching = countdown;
    this.backSteps = this.aimingBack ? this.backSteps + 1 : 0;
    const result: TouchSample = {
      steer: this.steer, brake: this.isHeld('brake'), launch: this.isHeld('launch'),
      drift: this.driftTapped || this.isHeld('drift'), item: this.thrown,
    };
    this.driftTapped = false;
    this.thrown = null;
    return result;
  }

  get steer(): number {
    const { stick } = this;
    return stick ? steerFromOffset(stick.offset, this.reachToward(stick.offset, stick.x)) : 0;
  }

  /** 搖桿中心與手指位移；轉向只看水平的 offset。沒有按住時為 null。 */
  get stick(): { readonly x: number; readonly y: number; readonly offset: number; readonly offsetY: number } | null {
    const contact = this.find('steer');
    return contact ? { x: contact.originX, y: contact.originY, offset: contact.x - contact.originX, offsetY: contact.y - contact.originY } : null;
  }

  get isLaunching(): boolean {
    return this.launching;
  }

  get aimingBack(): boolean {
    const contact = this.find('item');
    return contact !== undefined && contact.y - contact.originY > BACK_SWIPE;
  }

  get lookBack(): boolean {
    return this.aimingBack && this.backSteps > LOOK_BACK_STEPS;
  }

  isHeld(role: ContactRole): boolean {
    return this.find(role) !== undefined;
  }

  private find(role: ContactRole): Contact | undefined {
    for (const contact of this.contacts.values()) if (contact.role === role) return contact;
    return undefined;
  }

  private releaseRole(role: ContactRole): void {
    for (const [id, contact] of this.contacts) if (contact.role === role) this.contacts.delete(id);
  }

  /** 該側的行程；靠近螢幕邊緣時縮短，確保仍能打到滿舵。 */
  private reachToward(direction: number, originX: number): number {
    const space = direction < 0 ? originX - this.edges.left : this.edges.right - originX;
    return clamp(space - EDGE_MARGIN, Math.min(MIN_REACH, this.reach), this.reach);
  }

  /** 手指超出行程時拖著中心走，反打時不必先滑回原點。 */
  private follow(originX: number, x: number): number {
    const reach = this.reachToward(x - originX, originX);
    return clamp(originX, x - reach, x + reach);
  }
}
