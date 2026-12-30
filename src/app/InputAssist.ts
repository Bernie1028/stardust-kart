import type { Kart, KartInput } from '../sim/kart/Kart';
import type { RaceWorld } from '../sim/race/RaceWorld';

/** 還不能使用道具時，按鍵保留多久。 */
const ITEM_BUFFER = 0.25;
/** 在跳台上提早按下的特技，保留到離地為止的上限。 */
const TRICK_BUFFER = 0.4;

/**
 * 玩家的按鍵容錯：提早一點按下的道具與特技不會落空。
 * 只整理玩家輸入，不改變模擬規則，因此對手、重播與計時紀錄都不受影響。
 */
export class InputAssist {
  private itemTime = 0;
  private itemBack = false;
  private trickTime = 0;
  private driftWasHeld = false;
  private wasDenied = false;

  constructor(private readonly world: RaceWorld, private readonly kart: Kart) {}

  /** 這一步按了道具鍵，但手上沒有道具。 */
  get denied(): boolean {
    return this.wasDenied;
  }

  /** 就地調整這一步的輸入。 */
  apply(input: KartInput, dt: number): void {
    this.bufferItem(input, dt);
    this.bufferTrick(input, dt);
  }

  private bufferItem(input: KartInput, dt: number): void {
    const { kart } = this;
    const waiting = kart.items.length > 0 || kart.rouletteItem !== null;
    this.wasDenied = input.useItem && !waiting && this.world.phase !== 'countdown' && !kart.finished;
    if (input.useItem && waiting) {
      this.itemTime = ITEM_BUFFER;
      this.itemBack = input.aimBack;
    }
    input.useItem = false;
    if (this.itemTime <= 0) return;
    const usable = kart.items.length > 0 && !kart.stunned && !kart.falling && kart.comet <= 0;
    if (!usable) {
      this.itemTime -= dt;
      return;
    }
    input.useItem = true;
    input.aimBack = this.itemBack;
    this.itemTime = 0;
  }

  /** 在跳台上按甩尾時先不小跳，等離地後改做特技。 */
  private bufferTrick(input: KartInput, dt: number): void {
    const { kart } = this;
    const pressed = input.drift && !this.driftWasHeld;
    this.driftWasHeld = input.drift;
    const onRamp = kart.grounded && this.world.track.rampHeight(kart.cursor) > 0;
    if (pressed && onRamp && kart.driftDir === 0) this.trickTime = TRICK_BUFFER;
    if (this.trickTime <= 0) return;
    this.trickTime -= dt;
    if (kart.trickReady) {
      input.drift = true;
      this.trickTime = 0;
    } else if (onRamp && this.trickTime > 0) {
      input.drift = false;
    } else {
      // 沒有飛起來：補回原本的小跳，不讓這次按鍵落空
      input.drift = true;
      this.trickTime = 0;
    }
  }
}
