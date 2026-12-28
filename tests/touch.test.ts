import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { InputManager } from '../src/app/InputManager';
import { detectTouch, InputMode } from '../src/app/InputMode';
import { STICK_REACH, steerFromOffset, TouchInput, knobPosition } from '../src/app/TouchInput';
import { neutralInput, type KartInput } from '../src/sim/kart/Kart';

const REACH = STICK_REACH.medium;
const EDGES = { left: 0, right: 800 };
const COUNTDOWN = false;
const RACING = true;

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('navigator', { getGamepads: () => [] });
  vi.stubGlobal('HTMLInputElement', class {});
});
afterEach(() => vi.unstubAllGlobals());

const createInput = (touching = true): { input: InputManager; touch: TouchInput; mode: InputMode; sample: (racing: boolean) => KartInput } => {
  const mode = new InputMode({ coarse: touching, forced: false });
  const input = new InputManager(mode);
  const out = neutralInput();
  const sample = (racing: boolean): KartInput => {
    input.sample(out, racing);
    return { ...out };
  };
  return { input, touch: input.touch, mode, sample };
};

const keyDown = (code: string): void => {
  window.dispatchEvent(Object.assign(new Event('keydown'), { code }));
};

// ── 方向搖桿 ──

test('死區內不轉向，超過後從零開始連續增加', () => {
  expect(steerFromOffset(REACH * 0.09, REACH)).toBe(0);
  expect(steerFromOffset(REACH * 0.12, REACH)).toBeGreaterThan(0);
  expect(steerFromOffset(REACH * 0.12, REACH)).toBeLessThan(0.05);
});

test('推到底為滿舵，左右對稱且不會超過 1', () => {
  expect(steerFromOffset(REACH, REACH)).toBe(1);
  expect(steerFromOffset(-REACH * 3, REACH)).toBe(-1);
  expect(steerFromOffset(-20, REACH)).toBeCloseTo(-steerFromOffset(20, REACH));
});

test('小幅度的反應比線性柔和，方便微調', () => {
  expect(steerFromOffset(REACH * 0.5, REACH)).toBeLessThan(0.45);
});

test('手指超出行程時中心會跟隨，往回滑立刻反應', () => {
  const touch = new TouchInput();
  touch.press(1, 'steer', 200, 200, EDGES);
  touch.move(1, 400, 200);
  expect(touch.steer).toBe(1);
  touch.move(1, 400 - REACH * 2, 200);
  expect(touch.steer).toBe(-1);
});

test('按在螢幕邊緣時縮短該側行程，仍能打到滿舵', () => {
  const touch = new TouchInput();
  touch.press(1, 'steer', 52, 200, EDGES);
  touch.move(1, 12, 200);
  expect(touch.steer).toBe(-1);
});

test('靈敏度越高，所需的滑動距離越短', () => {
  const steerAt = (reach: number): number => {
    const touch = new TouchInput();
    touch.reach = reach;
    touch.press(1, 'steer', 300, 200, EDGES);
    touch.move(1, 330, 200);
    return touch.steer;
  };
  expect(steerAt(STICK_REACH.high)).toBeGreaterThan(steerAt(STICK_REACH.medium));
  expect(steerAt(STICK_REACH.medium)).toBeGreaterThan(steerAt(STICK_REACH.low));
});

// ── 多點觸控與卡住的指標 ──

test('轉向、甩尾、煞車可同時按住，放開其中一指不影響其他', () => {
  const { touch, sample } = createInput();
  touch.press(1, 'steer', 200, 200, EDGES);
  touch.move(1, 200 + REACH, 200);
  touch.press(2, 'drift', 700, 300);
  touch.press(3, 'brake', 600, 300);
  expect(sample(RACING)).toMatchObject({ steer: 1, drift: true, brake: 1 });
  touch.release(2);
  expect(sample(RACING)).toMatchObject({ steer: 1, drift: false, brake: 1 });
  touch.release(1);
  expect(sample(RACING)).toMatchObject({ steer: 0, brake: 1 });
});

test('系統取消觸控時放開按鍵，且不會丟出道具', () => {
  const { touch, sample } = createInput();
  touch.press(1, 'drift', 700, 300);
  touch.press(2, 'item', 700, 200);
  sample(RACING);
  touch.cancel(1);
  touch.cancel(2);
  expect(sample(RACING)).toMatchObject({ drift: false, useItem: false });
});

test('視窗失焦時全部放開，之後的移動不會讓操作復活', () => {
  const { touch, sample } = createInput();
  touch.press(1, 'steer', 200, 200, EDGES);
  touch.press(2, 'brake', 600, 300);
  window.dispatchEvent(new Event('blur'));
  touch.move(1, 300, 200);
  expect(sample(RACING)).toMatchObject({ steer: 0, brake: 0 });
});

test('漏掉放開事件時，新的手指會接手方向', () => {
  const touch = new TouchInput();
  touch.press(1, 'steer', 200, 200, EDGES);
  touch.move(1, 264, 200);
  touch.press(5, 'steer', 220, 200, EDGES);
  expect(touch.steer).toBe(0);
  touch.release(5);
  expect(touch.steer).toBe(0);
});

test('兩次取樣之間的快速輕點不會遺漏小跳', () => {
  const { touch, sample } = createInput();
  sample(RACING);
  touch.press(1, 'drift', 700, 300);
  touch.release(1);
  expect(sample(RACING).drift).toBe(true);
  expect(sample(RACING).drift).toBe(false);
});

// ── 道具 ──

test('輕點往前使用一次，往下滑再放開則往後丟', () => {
  const { touch, sample } = createInput();
  touch.press(1, 'item', 700, 200);
  expect(sample(RACING).useItem).toBe(false);
  touch.release(1);
  expect(sample(RACING)).toMatchObject({ useItem: true, aimBack: false });
  expect(sample(RACING).useItem).toBe(false);
  touch.press(2, 'item', 700, 200);
  touch.move(2, 700, 240);
  touch.release(2);
  expect(sample(RACING)).toMatchObject({ useItem: true, aimBack: true });
  expect(sample(RACING).aimBack).toBe(false);
});

test('下滑後按住才切換後視，快速下滑不會讓鏡頭閃動', () => {
  const { input, touch, sample } = createInput();
  touch.press(1, 'item', 700, 200);
  touch.move(1, 700, 240);
  sample(RACING);
  expect(input.lookBack).toBe(false);
  for (let i = 0; i < 20; i++) sample(RACING);
  expect(input.lookBack).toBe(true);
  touch.release(1);
  expect(input.lookBack).toBe(false);
});

// ── 自動油門與起跑 ──

test('倒數期間不自動給油，因此不會熄火；開始後自動加速', () => {
  const { sample } = createInput();
  expect(sample(COUNTDOWN).throttle).toBe(0);
  expect(sample(RACING).throttle).toBe(1);
});

test('倒數時按住起跑鈕等於踩油門，開始後不會變成甩尾', () => {
  const { touch, sample } = createInput();
  sample(COUNTDOWN);
  touch.press(1, 'drift', 700, 300);
  expect(sample(COUNTDOWN)).toMatchObject({ throttle: 1, drift: false });
  expect(sample(RACING)).toMatchObject({ throttle: 1, drift: false });
  touch.release(1);
  touch.press(2, 'drift', 700, 300);
  expect(sample(RACING).drift).toBe(true);
});

test('倒數時放開起跑鈕即鬆開油門', () => {
  const { touch, sample } = createInput();
  sample(COUNTDOWN);
  touch.press(1, 'drift', 700, 300);
  sample(COUNTDOWN);
  touch.release(1);
  expect(sample(COUNTDOWN).throttle).toBe(0);
});

test('煞車時停止自動油門', () => {
  const { touch, sample } = createInput();
  touch.press(1, 'brake', 600, 300);
  expect(sample(RACING)).toMatchObject({ throttle: 0, brake: 1 });
});

test('觸控的自動油門不改動鍵盤設定，切回鍵盤後即失效', () => {
  const { input, sample } = createInput();
  expect(sample(RACING).throttle).toBe(1);
  expect(input.autoAccelerate).toBe(false);
  keyDown('KeyA');
  expect(sample(RACING).throttle).toBe(0);
});

// ── 輸入來源切換 ──

test('觸控顯示、按下遊戲按鍵隱藏，音量鍵等無關按鍵不切換', () => {
  const { mode } = createInput(false);
  const changes: boolean[] = [];
  mode.onChange((touch) => changes.push(touch));
  window.dispatchEvent(Object.assign(new Event('pointerup'), { pointerType: 'mouse' }));
  window.dispatchEvent(Object.assign(new Event('pointerup'), { pointerType: 'touch' }));
  keyDown('AudioVolumeUp');
  expect(mode.isTouch).toBe(true);
  keyDown('ArrowLeft');
  expect(changes).toEqual([true, false]);
});

test('使用手把會隱藏觸控，閒置的手把不會', () => {
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  vi.stubGlobal('navigator', { getGamepads: () => [{ connected: true, mapping: 'standard', axes: [0.1, 0], buttons }] });
  const { input, mode } = createInput();
  input.pollMenu(0.016);
  expect(mode.isTouch).toBe(true);
  buttons[7] = { pressed: true, value: 1 };
  input.pollMenu(0.016);
  expect(mode.isTouch).toBe(false);
});

test('網址強制觸控時不受鍵盤影響，也不視為觸控裝置', () => {
  const detected = detectTouch('?touch=1', false);
  const mode = new InputMode(detected);
  mode.report('keyboard');
  expect(mode.isTouch).toBe(true);
  expect(mode.isTouchDevice).toBe(false);
  expect(new InputMode(detectTouch('', true)).isTouch).toBe(true);
  expect(new InputMode(detectTouch('', false)).isTouch).toBe(false);
});

test('旋鈕永遠留在外圈內，水平位置如實反映轉向量', () => {
  for (const [dx, dy] of [[30, 0], [40, 200], [-64, 50], [300, -300], [0, 90]]) {
    const knob = knobPosition(dx, dy, 64);
    expect(Math.hypot(knob.x, knob.y)).toBeLessThanOrEqual(64 + 1e-9);
    expect(knob.x).toBe(Math.max(-64, Math.min(64, dx)));
  }
});

test('上下推不影響轉向', () => {
  const touch = new TouchInput();
  touch.press(1, 'steer', 100, 300);
  touch.move(1, 100, 240);
  expect(touch.sample(false).steer).toBe(0);
  touch.move(1, 140, 300);
  const level = touch.sample(false).steer;
  touch.move(1, 140, 250);
  expect(touch.sample(false).steer).toBe(level);
});
