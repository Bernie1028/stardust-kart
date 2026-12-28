import { expect, test } from 'vitest';
import { slotView } from '../src/ui/itemSlot';

test('持有的道具顯示圖示，多次使用者附上剩餘次數', () => {
  const kart = { items: [{ id: 'turbo3' as const, uses: 2 }, { id: 'disc' as const, uses: 1 }], rouletteItem: null, rouletteTime: 0 };
  expect(slotView(kart, 0)).toEqual({ id: 'turbo3', held: true, rolling: false, uses: '×2' });
  expect(slotView(kart, 1)).toEqual({ id: 'disc', held: true, rolling: false, uses: '' });
});

test('抽選動畫只出現在下一個空欄位', () => {
  const kart = { items: [], rouletteItem: 'bomb' as const, rouletteTime: 0.5 };
  expect(slotView(kart, 0)).toMatchObject({ held: false, rolling: true });
  expect(slotView(kart, 0).id).not.toBeNull();
  expect(slotView(kart, 1)).toEqual({ id: null, held: false, rolling: false, uses: '' });
});
