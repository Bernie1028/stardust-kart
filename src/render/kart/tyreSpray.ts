import { Color } from 'three';
import type { ThemeId } from '../../data/types';
import type { GroundSurface } from '../../sim/track/Track';
import type { Particles } from '../fx/Particles';

/** 一團由輪胎揚起的煙塵。 */
export interface Puff {
  readonly color: Color;
  readonly alpha: number;
  readonly size: number;
  readonly grow: number;
  readonly life: number;
  /** 往上揚起的速度。 */
  readonly lift: number;
  /** 一併濺起的碎屑顏色。 */
  readonly chips?: Color;
}

/** 每走多遠揚起一團；以距離而非時間計算，高速時才不會斷成一顆一顆。 */
const SPACING = 0.48;
/** 低畫質時拉開間距，避免塞滿粒子池而擠掉其他特效。 */
export const spacingFor = (density: number): number => SPACING / Math.max(0.5, density);
/** 一次移動超過此距離視為重生或傳送，不補中間的煙塵。 */
const JUMP = 6;
const FULL_SPEED = 28;

const smoke = (hex: string, alpha = 0.27): Puff => ({ color: new Color(hex), alpha, size: 0.7, grow: 3, life: 0.6, lift: 0.7 });
const sand = (hex: string, alpha = 0.36): Puff => ({ color: new Color(hex), alpha, size: 0.65, grow: 3.2, life: 0.7, lift: 1.7 });

export interface Palette {
  readonly drift: Puff;
  readonly loose: Partial<Record<GroundSurface, Puff>>;
}

const DRIFT = smoke('#ebecf3');

/** 有專屬顏色的場地；其餘使用地面色。 */
const PALETTES: Partial<Record<ThemeId, Palette>> = {
  coral: { drift: smoke('#c9ccd2'), loose: { offroad: sand('#e6d2a4'), dirt: sand('#b58d60') } },
  canyon: { drift: smoke('#dcae98'), loose: { offroad: sand('#ecb286'), dirt: sand('#bd7048') } },
  aurora: {
    drift: smoke('#b3cbf8', 0.25),
    loose: { offroad: { ...sand('#e2ecff', 0.42), lift: 2.1 }, ice: { ...sand('#dcebff', 0.22), size: 0.35, lift: 1, chips: new Color(0.55, 0.8, 1.1) } },
  },
  neon: { drift: smoke('#5a5484', 0.28), loose: {} },
};

export const paletteFor = (theme: ThemeId, ground: Color): Palette => {
  const dust: Puff = { ...sand('#ffffff'), color: ground };
  const own = PALETTES[theme];
  return { drift: own?.drift ?? DRIFT, loose: { offroad: dust, dirt: dust, ...own?.loose } };
};

/** 決定輪胎此刻揚起什麼；鬆軟路面優先於甩尾煙。 */
export const puffOn = ({ drift, loose }: Palette, surface: GroundSurface, drifting: boolean): Puff | null => loose[surface] ?? (drifting ? drift : null);

interface Trail { x: number; y: number; z: number; left: number; live: boolean }

/** 沿輪胎實際走過的路徑等距揚起煙塵。 */
export class TyreSpray {
  private readonly trails: readonly Trail[] = [0, 1].map(() => ({ x: 0, y: 0, z: 0, left: 0, live: false }));

  constructor(private readonly particles: Pick<Particles, 'emitGlow' | 'emitSmoke'>, private readonly spacing = SPACING) {}

  /** puff 為 null 時中斷；visible 為車輛的不透明度，淡出中的車同步減少煙塵。 */
  trace(wheel: number, x: number, y: number, z: number, puff: Puff | null, speed: number, visible: number): void {
    const trail = this.trails[wheel];
    const distance = Math.hypot(x - trail.x, z - trail.z);
    if (puff && trail.live && distance > 0 && distance < JUMP) {
      let at = trail.left;
      for (; at < distance; at += this.spacing) {
        const t = at / distance;
        if (Math.random() <= visible) this.emit(puff, trail.x + (x - trail.x) * t, trail.y + (y - trail.y) * t, trail.z + (z - trail.z) * t, speed);
      }
      trail.left = at - distance;
    } else trail.left = 0;
    trail.x = x;
    trail.y = y;
    trail.z = z;
    trail.live = puff !== null;
  }

  private emit(puff: Puff, x: number, y: number, z: number, speed: number): void {
    const jitter = (amount: number): number => (Math.random() - 0.5) * amount;
    const force = Math.min(1, speed / FULL_SPEED);
    this.particles.emitSmoke({
      x: x + jitter(0.25), y: y + 0.12, z: z + jitter(0.25), vx: jitter(1.6), vy: puff.lift * (0.5 + Math.random()) * force, vz: jitter(1.6),
      life: puff.life * (0.8 + Math.random() * 0.4), size: puff.size * (0.8 + Math.random() * 0.4), grow: puff.grow, color: puff.color, alpha: puff.alpha * force, drag: 1.6,
    });
    if (!puff.chips) return;
    this.particles.emitGlow({
      x, y: y + 0.06, z, vx: jitter(5), vy: 1 + Math.random() * 2.4 * force, vz: jitter(5), life: 0.25 + Math.random() * 0.25, size: 0.05, color: puff.chips, alpha: 0.8 * force, gravity: 12, stretch: 0.12,
    });
  }
}
