import { ITEMS, ITEM_IDS } from '../data/items';
import type { ItemId } from '../data/types';
import type { Kart } from '../sim/kart/Kart';

const ROULETTE_RATE = 13;

export interface SlotView {
  /** 要顯示的圖示；空欄位為 null。 */
  readonly id: ItemId | null;
  readonly held: boolean;
  readonly rolling: boolean;
  /** 多次使用的道具剩餘次數，例如「×2」。 */
  readonly uses: string;
}

/** 道具欄位的顯示內容，HUD 與觸控道具鈕共用。 */
export const slotView = (kart: Pick<Kart, 'items' | 'rouletteItem' | 'rouletteTime'>, index: number): SlotView => {
  const slot = kart.items[index];
  if (slot) return { id: slot.id, held: true, rolling: false, uses: ITEMS[slot.id].uses > 1 ? `×${slot.uses}` : '' };
  const rolling = index === kart.items.length && kart.rouletteItem !== null;
  const id = rolling ? ITEM_IDS[Math.floor(kart.rouletteTime * ROULETTE_RATE) % ITEM_IDS.length] : null;
  return { id, held: false, rolling, uses: '' };
};
