import { clamp, damp } from '../../core/math';
import { Spring } from '../../core/Spring';
import type { Kart } from '../../sim/kart/Kart';

/** 水平方向。世界座標，或車身座標（+x 為車的左側，+z 為前方）。 */
export interface Direction {
  readonly x: number;
  readonly z: number;
}

const DEGREE = Math.PI / 180;
/** 最重的撞擊下車身側傾與前後點頭的角度。 */
export const MAX_ROLL = 5 * DEGREE;
const MAX_PITCH = 2.5 * DEGREE;
const MAX_SHIFT = 0.05;
const DRIVER_ANGLE = 4 * DEGREE;
const HEAD_ANGLE = 5 * DEGREE;
/** 輕擦也保留一點晃動。 */
const MIN_SWAY = 0.2;
const MASS_RANGE = [0.75, 1.25] as const;
/** 這段時間內只接受更強的撞擊，避免被多車夾擊時抖動。 */
const HOLD = 0.12;
const FADE_RATE = 20;

/** 兩車互撞時 b 被推開的方向；a 的方向相反。 */
export const bumpPush = (a: Direction, b: Direction): Direction => {
  const distance = Math.hypot(b.x - a.x, b.z - a.z);
  return distance > 0 ? { x: (b.x - a.x) / distance, z: (b.z - a.z) / distance } : { x: 0, z: 0 };
};

/** 撞牆時被推回賽道內側的方向。 */
export const wallPush = ({ cursor: { ribbon, index, lateral } }: Kart): Direction => {
  const side = Math.sign(lateral);
  return { x: ribbon.tz[index] * side, z: -ribbon.tx[index] * side };
};

export const toLocal = ({ x, z }: Direction, heading: number): Direction => {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  return { x: x * cos - z * sin, z: x * sin + z * cos };
};

/** 與模擬的推擠比例一致：越輕的車晃得越明顯。 */
export const massFactor = (own: number, other: number): number => clamp((2 * other) / (own + other), ...MASS_RANGE);

/** 車身、車手與頭部各自的擺動；越上層越慢，自然形成延遲。 */
class SwayPart {
  readonly side: Spring;
  readonly front: Spring;

  constructor(frequency: number, damping: number) {
    this.side = new Spring(frequency, damping);
    this.front = new Spring(frequency, damping);
  }
}

/** 碰撞後的車身晃動。只影響外觀，不改變車輛的位置與朝向。 */
export class ImpactSway {
  private readonly body = new SwayPart(22, 0.35);
  private readonly driver = new SwayPart(15, 0.4);
  private readonly head = new SwayPart(12, 0.45);
  private readonly parts = [this.body, this.driver, this.head];
  private strength = 0;
  private hold = 0;
  private weight = 1;

  /** motion 為幅度倍率；玩家要求減少動態效果時調低。 */
  constructor(private readonly motion = 1) {}

  /** push 為車身座標的受力方向，intensity 為 0 到 1。 */
  hit(push: Direction, intensity: number, mass = 1): void {
    const strength = Math.min(1, (MIN_SWAY + (1 - MIN_SWAY) * intensity) * mass);
    if (this.hold > 0 && strength <= this.strength) return;
    this.strength = strength;
    this.hold = HOLD;
    for (const part of this.parts) {
      part.side.kick(push.x * strength);
      part.front.kick(push.z * strength);
    }
  }

  /** active 為 false 時（打滑、特技）淡出，讓位給原有動作。 */
  update(dt: number, active: boolean): void {
    this.hold = Math.max(0, this.hold - dt);
    this.weight = damp(this.weight, active ? 1 : 0, FADE_RATE, dt);
    for (const part of this.parts) {
      part.side.step(dt);
      part.front.step(dt);
    }
  }

  reset(): void {
    for (const part of this.parts) {
      part.side.reset();
      part.front.reset();
    }
    this.hold = 0;
  }

  /** 正值為車頂倒向右側。 */
  get roll(): number {
    return -this.scaled(this.body.side) * MAX_ROLL;
  }

  /** 正值為車頭下壓。 */
  get pitch(): number {
    return -this.scaled(this.body.front) * MAX_PITCH;
  }

  /** 車身往左側的位移（公尺）。 */
  get shift(): number {
    return this.scaled(this.body.side) * MAX_SHIFT;
  }

  /** 車手與頭部因慣性往受力的反方向晃。 */
  get driverRoll(): number {
    return this.scaled(this.driver.side) * DRIVER_ANGLE;
  }

  get headRoll(): number {
    return this.scaled(this.head.side) * HEAD_ANGLE;
  }

  get headPitch(): number {
    return this.scaled(this.head.front) * -HEAD_ANGLE;
  }

  private scaled(spring: Spring): number {
    return clamp(spring.value, -1, 1) * this.weight * this.motion;
  }
}
