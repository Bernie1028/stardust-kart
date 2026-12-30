import type { SimEvent } from '../sim/events';
import { LIGHT_IMPACT, onImpact } from '../sim/impacts';
import { driftTierOf } from '../sim/kart/drift';
import type { RaceWorld } from '../sim/race/RaceWorld';
import type { InputMode } from './InputMode';

export interface Rumble {
  /** 低頻大馬達，0 到 1。 */
  readonly strong: number;
  /** 高頻小馬達，0 到 1。 */
  readonly weak: number;
  readonly ms: number;
}

const MIN_LANDING = 0.4;
/** 手機馬達只能開關，更短的震動感覺不到。 */
const MIN_PHONE_MS = 10;

/** 開啟震動設定時的試震。 */
export const SAMPLE_RUMBLE: Rumble = { strong: 0.6, weak: 0.6, ms: 160 };

const boostRumble = ({ kind, power }: Extract<SimEvent, { type: 'boost' }>): Rumble => {
  if (kind === 'item' || kind === 'start') return { strong: 0.8, weak: 0.6, ms: 280 };
  if (kind !== 'drift') return { strong: 0.35, weak: 0.4, ms: 140 };
  const tier = driftTierOf(power);
  return { strong: 0.2 + tier * 0.2, weak: 0.3 + tier * 0.15, ms: 100 + tier * 50 };
};

/** 玩家該感受到的震動；與玩家無關的事件為 null。 */
export const rumbleFor = (event: SimEvent, player: number): Rumble | null => {
  if (event.type === 'bump') {
    return event.a === player || event.b === player ? { strong: 0.3 + event.intensity * 0.4, weak: 0.3, ms: 90 } : null;
  }
  if (event.type === 'hit' && event.by === player && event.kart !== player) return { strong: 0.15, weak: 0.7, ms: 90 };
  if (!('kart' in event) || event.kart !== player) return null;
  switch (event.type) {
    case 'hit': return { strong: 1, weak: 0.9, ms: 380 };
    case 'fall': return { strong: 0.7, weak: 0.3, ms: 260 };
    case 'stall': return { strong: 0.5, weak: 0.2, ms: 300 };
    case 'shieldBreak': return { strong: 0.5, weak: 0.7, ms: 200 };
    case 'finish': return { strong: 0.5, weak: 0.6, ms: 420 };
    case 'boost': return boostRumble(event);
    case 'driftTier': return { strong: 0, weak: 0.3 + event.tier * 0.2, ms: 25 + event.tier * 15 };
    case 'wallHit': return event.intensity < LIGHT_IMPACT ? null : { strong: 0.3 + event.intensity * 0.6, weak: 0.3, ms: 120 };
    case 'land': return event.impact < MIN_LANDING ? null : { strong: event.impact * 0.6, weak: 0.1, ms: 100 };
    case 'itemReady': return { strong: 0, weak: 0.35, ms: 40 };
    default: return null;
  }
};

const powerOf = ({ strong, weak }: Rumble): number => Math.max(strong, weak);
/** 裝置不支援或已拔除時略過即可，震動不影響遊戲進行。 */
const ignore = (): void => undefined;

/** 依最後使用的裝置震動手把或手機；鍵盤沒有震動。 */
export class Haptics {
  private isEnabled = true;
  private power = 0;
  private until = 0;

  constructor(private readonly mode: InputMode, private readonly gamepad: () => Gamepad | null, private readonly now = () => performance.now()) {}

  get enabled(): boolean {
    return this.isEnabled;
  }

  set enabled(enabled: boolean) {
    if (this.isEnabled && !enabled) this.stop();
    this.isEnabled = enabled;
  }

  /** iPhone 的瀏覽器沒有震動功能；電腦可能隨時接上手把。 */
  get isAvailable(): boolean {
    return !this.mode.isTouchDevice || 'vibrate' in navigator;
  }

  play(rumble: Rumble): void {
    if (!this.isEnabled) return;
    const now = this.now();
    if (now < this.until && powerOf(rumble) < this.power) return;
    this.power = powerOf(rumble);
    this.until = now + rumble.ms;
    if (this.mode.source === 'touch') navigator.vibrate?.(Math.max(MIN_PHONE_MS, Math.round(rumble.ms * this.power * 0.6)));
    else if (this.mode.source === 'gamepad') this.playPad(rumble);
  }

  stop(): void {
    this.until = 0;
    if (this.mode.source === 'touch') navigator.vibrate?.(0);
    void this.gamepad()?.vibrationActuator?.reset?.().catch(ignore);
  }

  /** 回傳取消訂閱函式。 */
  bind(world: RaceWorld, player: number): () => void {
    const types = ['hit', 'fall', 'stall', 'shieldBreak', 'finish', 'boost', 'driftTier', 'land', 'itemReady'] as const;
    const react = (event: SimEvent): void => {
      // 完賽後由電腦接手駕駛，不再是玩家的操作
      if (world.karts[player].finished && event.type !== 'finish') return;
      const rumble = rumbleFor(event, player);
      if (rumble) this.play(rumble);
    };
    const offs = [onImpact(world, react), ...types.map((type) => world.events.on(type, react))];
    return () => offs.forEach((off) => off());
  }

  private playPad({ strong, weak, ms }: Rumble): void {
    const effect = this.gamepad()?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak });
    void effect?.catch(ignore);
  }
}
