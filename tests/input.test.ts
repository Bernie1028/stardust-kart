import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { InputManager, type MenuAction } from '../src/app/InputManager';
import { parseGhost } from '../src/app/SaveData';
import { neutralInput } from '../src/sim/kart/Kart';

const PAD_A = 0;
const PAD_START = 9;
let held: Set<number>;

beforeEach(() => {
  held = new Set();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('navigator', {
    getGamepads: () => [{
      connected: true, mapping: 'standard', axes: [0, 0],
      buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: held.has(i), value: held.has(i) ? 1 : 0 })),
    }],
  });
});
afterEach(() => vi.unstubAllGlobals());

test('按住油門時按下並放開暫停鍵，不會誤觸確定', () => {
  const input = new InputManager();
  const actions: MenuAction[] = [];
  held.add(PAD_A);
  input.pollMenu(0.016);
  input.onMenu((action) => actions.push(action) > 0);
  held.add(PAD_START);
  input.pollMenu(0.016);
  held.delete(PAD_START);
  input.pollMenu(0.016);
  expect(actions).toEqual(['pause']);
});

test('動作被處理後不再傳給後面的訂閱者', () => {
  const input = new InputManager();
  const later = vi.fn(() => true);
  input.onMenu(() => true);
  input.onMenu(later);
  held.add(PAD_START);
  input.pollMenu(0.016);
  expect(later).not.toHaveBeenCalled();
});

test('自動油門在倒數期間不作用', () => {
  const input = new InputManager();
  const out = neutralInput();
  input.autoAccelerate = true;
  input.sample(out, false);
  expect(out.throttle).toBe(0);
  input.sample(out, true);
  expect(out.throttle).toBe(1);
});

test('幽靈車的角色不存在或數值無效時忽略', () => {
  const ghost = { character: 'kiro', time: 90, version: '1.1', frames: [0, 0, 0, 0] };
  expect(parseGhost(JSON.stringify(ghost))).toEqual(ghost);
  expect(parseGhost(JSON.stringify({ ...ghost, character: 'removed' }))).toBeNull();
  expect(parseGhost(JSON.stringify({ ...ghost, frames: [1, 2] }))).toBeNull();
});
