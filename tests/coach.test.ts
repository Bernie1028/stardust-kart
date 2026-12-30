import { expect, test, vi } from 'vitest';
import { adviceFor, easierDifficulty } from '../src/app/advice';
import { Coach, LESSON_GOAL, NO_PROGRESS, type LessonProgress, type PromptId } from '../src/app/Coach';
import { InputMode } from '../src/app/InputMode';
import { parseSave } from '../src/app/SaveData';
import { SIM_DT } from '../src/core/FixedLoop';
import { neutralInput, type KartInput } from '../src/sim/kart/Kart';
import type { RaceWorld } from '../src/sim/race/RaceWorld';
import { promptText } from '../src/ui/coachText';
import { makeSolo } from './helpers';

const start = (progress: LessonProgress = NO_PROGRESS) => {
  const world = makeSolo();
  const onProgress = vi.fn();
  return { world, player: world.player!, onProgress, coach: new Coach(world, world.player!, progress, onProgress) };
};

const drive = (world: RaceWorld, coach: Coach, seconds: number, input: Partial<KartInput>): Set<PromptId | null> => {
  const seen = new Set<PromptId | null>();
  for (let i = 0; i < seconds / SIM_DT; i++) {
    world.step(SIM_DT, { ...neutralInput(), ...input });
    coach.update(SIM_DT);
    seen.add(coach.prompt);
  }
  return seen;
};

test('停在原地時提示油門，前進後消失', () => {
  const { world, coach } = start({ drift: LESSON_GOAL, item: LESSON_GOAL });
  expect(drive(world, coach, 2, {})).toContain('throttle');
  drive(world, coach, 1.5, { throttle: 1 });
  expect(coach.prompt).toBeNull();
});

test('甩尾教學依序提示：入彎前、集氣、放開', () => {
  const { world, player, coach, onProgress } = start({ drift: 0, item: LESSON_GOAL });
  const { ribbon } = player.cursor;
  player.speed = 25;
  player.cursor.index = ribbon.indexAt(100);
  coach.update(SIM_DT);
  expect(coach.prompt, '直線上不提示').toBeNull();
  player.cursor.index = ribbon.indexAt(440);
  coach.update(SIM_DT);
  expect(coach.prompt).toBe('drift');
  player.cursor.index = ribbon.indexAt(100);
  coach.update(SIM_DT);
  expect(coach.prompt, '短暫離開彎道不會閃爍').toBe('drift');
  player.driftDir = 1;
  coach.update(SIM_DT);
  expect(coach.prompt).toBe('charge');
  player.driftTier = 1;
  coach.update(SIM_DT);
  expect(coach.prompt).toBe('release');
  world.events.emit({ type: 'boost', kart: player.id, kind: 'drift', power: 1 });
  expect(onProgress).toHaveBeenCalledExactlyOnceWith({ drift: 1, item: LESSON_GOAL });
  expect(coach.stats.driftBoosts).toBe(1);
});

test('學會後不再提示，也不再寫入進度，但仍統計操作', () => {
  const { world, player, coach, onProgress } = start({ drift: LESSON_GOAL, item: LESSON_GOAL });
  world.events.emit({ type: 'boost', kart: player.id, kind: 'drift', power: 1 });
  world.events.emit({ type: 'itemUse', kart: player.id, item: 'turbo' });
  expect(onProgress).not.toHaveBeenCalled();
  expect(coach.stats).toEqual({ driftBoosts: 1, itemsUsed: 1 });
  expect(drive(world, coach, 6, { throttle: 1 })).toEqual(new Set([null]));
});

test('持有道具時提示使用；其他車的操作與其他加速不列入', () => {
  const { world, player, coach, onProgress } = start({ drift: LESSON_GOAL, item: 0 });
  expect(player.items.length).toBeGreaterThan(0);
  coach.update(SIM_DT);
  expect(coach.prompt).toBe('item');
  world.events.emit({ type: 'itemUse', kart: player.id + 1, item: 'turbo' });
  world.events.emit({ type: 'boost', kart: player.id, kind: 'pad', power: 1 });
  expect(onProgress).not.toHaveBeenCalled();
  world.events.emit({ type: 'itemUse', kart: player.id, item: 'turbo' });
  world.events.emit({ type: 'itemUse', kart: player.id, item: 'turbo' });
  coach.update(SIM_DT);
  expect(coach.prompt).toBeNull();
  coach.dispose();
  world.events.emit({ type: 'itemUse', kart: player.id, item: 'turbo' });
  expect(coach.stats.itemsUsed).toBe(2);
});

test('按鍵名稱跟著最後使用的裝置；觸控自動加速，不提示油門', () => {
  const mode = new InputMode();
  expect(promptText('drift', mode.source)?.key).toBe('空白鍵');
  mode.report('gamepad');
  expect(promptText('drift', mode.source)?.key).toBe('RB');
  mode.report('touch');
  expect(promptText('item', mode.source)?.key).toBe('道具鈕');
  expect(promptText('throttle', mode.source)).toBeNull();
});

test('教學進度逐欄驗證，舊存檔視為尚未學習', () => {
  expect(parseSave('{}').lessons).toEqual(NO_PROGRESS);
  expect(parseSave(JSON.stringify({ lessons: { drift: 2, item: 'x', other: 5 } })).lessons).toEqual({ drift: 2, item: 0 });
});

test('賽後建議針對玩家少用的操作，前三名不顯示', () => {
  expect(adviceFor(3, { driftBoosts: 0, itemsUsed: 0 })).toBeNull();
  expect(adviceFor(8, { driftBoosts: 0, itemsUsed: 9 })).toContain('甩尾加速 0 次');
  expect(adviceFor(8, { driftBoosts: 9, itemsUsed: 1 })).toContain('1 次道具');
  expect(adviceFor(5, { driftBoosts: 9, itemsUsed: 9 })).toContain('紫色');
});

test('名次落後時才提供低一級的難度', () => {
  expect(easierDifficulty(8, 'normal')?.id).toBe('easy');
  expect(easierDifficulty(6, 'hard')?.id).toBe('normal');
  expect(easierDifficulty(5, 'normal')).toBeNull();
  expect(easierDifficulty(8, 'easy')).toBeNull();
});
