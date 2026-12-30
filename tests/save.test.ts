import { expect, test, vi } from 'vitest';
import { CORAL_BAY } from '../src/data/tracks/coralBay';
import { bestTimeOn, parseGhost, parseSave, recordVersion } from '../src/app/SaveData';

test('沒有存檔時使用預設值', () => {
  expect(parseSave(null).settings.quality).toBe('high');
});

test('損毀的存檔不會中斷遊戲，並留下警告', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  expect(parseSave('{oops').difficulty).toBe('normal');
  expect(warn).toHaveBeenCalledOnce();
});

test('逐欄驗證，保留有效欄位並捨棄無效欄位', () => {
  const save = parseSave(JSON.stringify({ settings: { music: 9, sfx: 0.3, quality: 'ultra' }, difficulty: 'hard', bestTimes: { a: 50, b: 'x', c: -1 } }));
  expect(save.settings).toMatchObject({ music: 0.7, sfx: 0.3, quality: 'high' });
  expect(save.difficulty).toBe('hard');
  expect(save.bestTimes).toEqual({ a: { time: 50, version: '1.1' } });
});

test('全新的觸控裝置預設中等畫質，但不覆蓋已儲存的選擇', () => {
  expect(parseSave(null, { touchDevice: true }).settings.quality).toBe('medium');
  expect(parseSave(JSON.stringify({ settings: { quality: 'high' } }), { touchDevice: true }).settings.quality).toBe('high');
  expect(parseSave(JSON.stringify({ settings: { quality: 'low' } }), { touchDevice: true }).settings.quality).toBe('low');
});

test('沒有觸控欄位的舊存檔仍可載入，並補上預設值', () => {
  const old = { settings: { music: 0.2, sfx: 0.4, quality: 'low', autoAccelerate: true }, character: 'kiro', difficulty: 'easy', bestTimes: {}, trophies: {} };
  expect(parseSave(JSON.stringify(old)).settings).toEqual({ ...old.settings, steerSensitivity: 'medium', swapHands: false, haptics: true });
});

test('觸控設定逐欄驗證', () => {
  const load = (settings: object) => parseSave(JSON.stringify({ settings })).settings;
  expect(load({ steerSensitivity: 'high', swapHands: true })).toMatchObject({ steerSensitivity: 'high', swapHands: true });
  expect(load({ steerSensitivity: 9, swapHands: 'yes' })).toMatchObject({ steerSensitivity: 'medium', swapHands: false, haptics: true });
});

test('計時紀錄只在相同規則版本下有效，其他存檔不受影響', () => {
  const version = recordVersion(CORAL_BAY);
  const load = (record: unknown) => parseSave(JSON.stringify({ bestTimes: { [CORAL_BAY.id]: record }, trophies: { normal: 1 } }));
  expect(bestTimeOn(load({ time: 90, version }), CORAL_BAY)).toBe(90);
  const outdated = load({ time: 90, version: '0.0' });
  expect(bestTimeOn(outdated, CORAL_BAY)).toBeUndefined();
  expect(outdated.trophies).toEqual({ normal: 1 });
  expect(bestTimeOn(load({ version }), CORAL_BAY)).toBeUndefined();
});

test('沒有版本的舊紀錄與幽靈車視為第一版規則', () => {
  expect(parseSave(JSON.stringify({ bestTimes: { x: 88 } })).bestTimes).toEqual({ x: { time: 88, version: '1.1' } });
  expect(parseGhost(JSON.stringify({ character: 'kiro', time: 88, frames: [0, 0, 0, 0] }))?.version).toBe('1.1');
});
