import type { ItemDef, ItemId } from './types';

/** 平衡原則：領先者拿防守與陷阱，落後者拿加速與逆轉道具。 */
export const ITEMS: Readonly<Record<ItemId, ItemDef>> = {
  turbo:  { id: 'turbo',  name: '噴射罐',   hint: '瞬間加速，可無視草地減速', uses: 1, weights: [12, 16, 20, 22, 20, 14, 8, 4] },
  turbo3: { id: 'turbo3', name: '三連噴射', hint: '可使用三次的加速',         uses: 3, weights: [0, 0, 4, 9, 14, 20, 22, 20] },
  disc:   { id: 'disc',   name: '彈跳盤',   hint: '直線飛行，碰牆反彈',       uses: 1, weights: [24, 22, 18, 14, 10, 6, 2, 0] },
  seeker: { id: 'seeker', name: '追蹤蜂',   hint: '沿賽道追擊前一名',         uses: 1, weights: [0, 14, 18, 18, 14, 10, 6, 2] },
  slime:  { id: 'slime',  name: '黏液',     hint: '丟在身後的陷阱',           uses: 1, weights: [38, 20, 10, 5, 2, 0, 0, 0] },
  shield: { id: 'shield', name: '泡泡盾',   hint: '抵擋一次攻擊',             uses: 1, weights: [12, 12, 10, 7, 4, 2, 0, 0] },
  bomb:   { id: 'bomb',   name: '煙火彈',   hint: '往前拋出，範圍爆炸',       uses: 1, weights: [0, 8, 12, 12, 10, 6, 2, 0] },
  prism:  { id: 'prism',  name: '稜鏡爆發', hint: '無敵並提升極速',           uses: 1, weights: [0, 0, 0, 4, 10, 18, 22, 22] },
  emp:    { id: 'emp',    name: '雷暴',     hint: '電擊所有領先的對手',       uses: 1, weights: [0, 0, 0, 0, 2, 5, 8, 10] },
  comet:  { id: 'comet',  name: '彗星衝刺', hint: '化為彗星自動高速前進',     uses: 1, weights: [0, 0, 0, 0, 0, 4, 14, 26] },
};

export const ITEM_IDS = Object.keys(ITEMS) as readonly ItemId[];
