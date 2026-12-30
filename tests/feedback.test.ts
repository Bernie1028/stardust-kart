import { afterEach, describe, expect, test, vi } from 'vitest';
import { Haptics, rumbleFor } from '../src/app/Haptics';
import { InputMode } from '../src/app/InputMode';
import { parseSave } from '../src/app/SaveData';
import { finishSound, tonicOffset } from '../src/audio/cues';
import { driftPower, driftTierOf } from '../src/sim/kart/drift';
import { hitText } from '../src/ui/hitText';
import { makeSolo } from './helpers';

const ME = 2;
afterEach(() => vi.unstubAllGlobals());

test('甩尾加速可由強度還原階級', () => {
  expect([1, 2, 3].map((tier) => driftTierOf(driftPower(tier)))).toEqual([1, 2, 3]);
});

describe('震動對應', () => {
  const strength = (event: Parameters<typeof rumbleFor>[0]): number => {
    const rumble = rumbleFor(event, ME);
    return rumble ? Math.max(rumble.strong, rumble.weak) * rumble.ms : 0;
  };

  test('只回應玩家自己的事件', () => {
    expect(rumbleFor({ type: 'hit', kart: 5, by: 1, cause: 'disc' }, ME)).toBeNull();
    expect(rumbleFor({ type: 'boost', kart: 5, kind: 'item', power: 1 }, ME)).toBeNull();
    expect(rumbleFor({ type: 'bump', a: 0, b: ME, intensity: 0.5 }, ME)).not.toBeNull();
  });

  test('被打中最強，打中別人是短促的確認', () => {
    const hurt = strength({ type: 'hit', kart: ME, by: 1, cause: 'disc' });
    const landed = strength({ type: 'hit', kart: 5, by: ME, cause: 'disc' });
    expect(landed).toBeGreaterThan(0);
    expect(hurt).toBeGreaterThan(landed * 3);
  });

  test('甩尾階級越高震動越明顯', () => {
    const tiers = [1, 2, 3].map((tier) => strength({ type: 'driftTier', kart: ME, tier }));
    expect(tiers[0]).toBeLessThan(tiers[1]);
    expect(tiers[1]).toBeLessThan(tiers[2]);
    const boosts = [1, 2, 3].map((tier) => strength({ type: 'boost', kart: ME, kind: 'drift', power: driftPower(tier) }));
    expect(boosts[0]).toBeLessThan(boosts[2]);
  });

  test('輕微擦牆不震動', () => {
    expect(rumbleFor({ type: 'wallHit', kart: ME, intensity: 0.1 }, ME)).toBeNull();
  });
});

test('完賽後由電腦接手駕駛，不再震動', () => {
  const world = makeSolo();
  const player = world.player!;
  const mode = new InputMode();
  mode.report('gamepad');
  const haptics = new Haptics(mode, () => null);
  const play = vi.spyOn(haptics, 'play');
  const off = haptics.bind(world, player.id);
  world.events.emit({ type: 'driftTier', kart: player.id, tier: 1 });
  player.finished = true;
  world.events.emit({ type: 'finish', kart: player.id, rank: 1, time: 90 });
  expect(play).toHaveBeenCalledTimes(2);
  world.events.emit({ type: 'driftTier', kart: player.id, tier: 2 });
  expect(play).toHaveBeenCalledTimes(2);
  off();
});

describe('震動裝置', () => {
  const STRONG = { strong: 1, weak: 1, ms: 300 };
  const SOFT = { strong: 0, weak: 0.2, ms: 50 };
  const setup = (source: 'touch' | 'gamepad' | 'keyboard') => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    const playEffect = vi.fn(() => Promise.resolve('complete'));
    const reset = vi.fn(() => Promise.resolve('complete'));
    const mode = new InputMode({ coarse: source === 'touch', forced: false });
    mode.report(source);
    let now = 0;
    const haptics = new Haptics(mode, () => ({ vibrationActuator: { playEffect, reset } }) as unknown as Gamepad, () => now);
    return { haptics, vibrate, playEffect, reset, advance: (ms: number) => { now += ms; } };
  };

  test('手把與手機各走各的裝置，鍵盤不震動', () => {
    const pad = setup('gamepad');
    pad.haptics.play(STRONG);
    expect(pad.playEffect).toHaveBeenCalledWith('dual-rumble', expect.objectContaining({ duration: 300, strongMagnitude: 1 }));
    expect(pad.vibrate).not.toHaveBeenCalled();
    const phone = setup('touch');
    phone.haptics.play(STRONG);
    expect(phone.vibrate).toHaveBeenCalledTimes(1);
    expect(phone.playEffect).not.toHaveBeenCalled();
    const keys = setup('keyboard');
    keys.haptics.play(STRONG);
    expect(keys.vibrate).not.toHaveBeenCalled();
    expect(keys.playEffect).not.toHaveBeenCalled();
  });

  test('強烈震動進行中不會被較弱的打斷，結束後恢復', () => {
    const { haptics, playEffect, advance } = setup('gamepad');
    haptics.play(STRONG);
    haptics.play(SOFT);
    expect(playEffect).toHaveBeenCalledTimes(1);
    advance(301);
    haptics.play(SOFT);
    expect(playEffect).toHaveBeenCalledTimes(2);
  });

  test('關閉後不震動，並停止進行中的震動', () => {
    const { haptics, playEffect, reset } = setup('gamepad');
    haptics.play(STRONG);
    haptics.enabled = false;
    expect(reset).toHaveBeenCalled();
    haptics.play(STRONG);
    expect(playEffect).toHaveBeenCalledTimes(1);
  });

  test('手把拒絕震動或不支援時不影響遊戲', async () => {
    const mode = new InputMode();
    mode.report('gamepad');
    const broken = { vibrationActuator: { playEffect: () => Promise.reject(new Error('x')), reset: () => Promise.reject(new Error('x')) } };
    expect(() => new Haptics(mode, () => broken as unknown as Gamepad).play(STRONG)).not.toThrow();
    expect(() => new Haptics(mode, () => ({}) as Gamepad).play(STRONG)).not.toThrow();
    expect(() => new Haptics(mode, () => null).stop()).not.toThrow();
    await Promise.resolve();
  });
});

test('震動預設開啟；系統要求減少動態效果時預設關閉，但尊重玩家的選擇', () => {
  const load = (settings: object, calm: boolean): boolean => parseSave(JSON.stringify({ settings }), { calm }).settings.haptics;
  expect(load({}, false)).toBe(true);
  expect(load({}, true)).toBe(false);
  expect(load({ haptics: true }, true)).toBe(true);
  expect(load({ haptics: false }, false)).toBe(false);
  expect(parseSave(null, { calm: true }).settings.haptics).toBe(false);
});

test('被擊中時說明原因與對象', () => {
  expect(hitText('disc', '楓火')).toBe('被楓火的彈跳盤打中！');
  expect(hitText('slime', null)).toBe('被自己的黏液打中！');
  expect(hitText('rush', '楓火')).toBe('被楓火撞飛！');
  expect(hitText('hazard', null)).toBe('撞上障礙物！');
});

test('完賽音效分三級，並依曲調移調', () => {
  expect([1, 2, 3, 4, 8].map(finishSound)).toEqual(['finishWin', 'finishGood', 'finishGood', 'finishPoor', 'finishPoor']);
  expect(['menu', 'coral', 'canyon', 'aurora', 'neon', 'results'].map((id) => tonicOffset(id as 'menu'))).toEqual([0, 2, 4, -1, 5, -5]);
});
