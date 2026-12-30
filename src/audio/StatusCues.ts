import { SIM_DT } from '../core/FixedLoop';
import { clamp } from '../core/math';
import type { Kart } from '../sim/kart/Kart';
import { TUNING } from '../sim/kart/tuning';
import type { AudioEngine } from './AudioEngine';
import { NoiseLoop } from './sfx/EngineVoice';
import type { SfxId } from './sfx/library';

/** 效果剩下這麼多秒時開始提示。 */
const EXPIRY_WARNING = 1.5;
const WRONG_WAY_DELAY = 0.7;
const WRONG_WAY_PERIOD = 0.8;
/** 稜鏡爆發期間循環的琶音，單位為相對基準音的半音。 */
const PRISM_NOTES = [0, 4, 7, 12, 16, 12, 7, 4];
const PRISM_PERIOD = 0.1;

/** 每隔一段時間觸發一次；條件中斷後重新計時。 */
class Pulse {
  private wait = 0;

  tick(active: boolean, period: number, dt: number): boolean {
    this.wait = active ? this.wait - dt : 0;
    if (!active || this.wait > 0) return false;
    this.wait = period;
    return true;
  }
}

/** 玩家身上持續狀態的聲音：進行中、快結束與結束。 */
export class StatusCues {
  private readonly comet: NoiseLoop;
  private readonly draft: NoiseLoop;
  private readonly prismPulse = new Pulse();
  private readonly expiryPulse = new Pulse();
  private readonly wrongWayPulse = new Pulse();
  private note = 0;
  private lastShield = 0;

  constructor(private readonly audio: AudioEngine, private readonly kart: Kart, private readonly play: (id: SfxId, semitones?: number) => void) {
    this.comet = new NoiseLoop(audio, 'bandpass', 0.6);
    this.draft = new NoiseLoop(audio, 'bandpass', 2.5);
  }

  update(dt: number): void {
    const { kart } = this;
    this.comet.update(kart.comet > 0 ? 0.3 : 0, 1100);
    const draft = clamp(kart.draftCharge / TUNING.draftCharge, 0, 1);
    this.draft.update(draft * 0.14, 600 + draft * 1200);
    if (this.prismPulse.tick(kart.prism > 0, PRISM_PERIOD, dt)) this.playPrismNote();

    const remaining = [kart.prism, kart.comet, kart.shield].filter((time) => time > 0 && time < EXPIRY_WARNING);
    const soonest = Math.min(...remaining);
    if (this.expiryPulse.tick(remaining.length > 0, clamp(soonest * 0.25, 0.1, 0.32), dt)) this.play('expiring');
    // 被打破時會瞬間歸零並另有破盾聲；自然到期才是從趨近零歸零
    if (this.lastShield > 0 && this.lastShield <= Math.max(dt, SIM_DT) * 2 && kart.shield === 0) this.play('shieldEnd');
    this.lastShield = kart.shield;

    if (this.wrongWayPulse.tick(kart.wrongWay > WRONG_WAY_DELAY, WRONG_WAY_PERIOD, dt)) this.play('wrongWay');
  }

  dispose(): void {
    this.comet.dispose();
    this.draft.dispose();
  }

  private playPrismNote(): void {
    this.play('prismNote', PRISM_NOTES[this.note]);
    this.note = (this.note + 1) % PRISM_NOTES.length;
    this.audio.duck(0.5, PRISM_PERIOD * 2);
  }
}
