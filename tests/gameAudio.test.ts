import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AudioEngine } from '../src/audio/AudioEngine';
import { GameAudio } from '../src/audio/GameAudio';
import { makeSolo } from './helpers';

const setVolumes = vi.fn();
/** 只有音量正常、其餘操作都會拋錯的音訊引擎。 */
const brokenEngine = (): AudioEngine => new Proxy({ setVolumes } as unknown as AudioEngine, {
  get: (target, key) => {
    if (key === 'setVolumes') return target.setVolumes;
    throw new Error(`音訊故障：${String(key)}`);
  },
});
/** 建立時正常、之後可隨時故障的音訊引擎；任何節點與方法都由同一個替身扮演。 */
const fragileEngine = (): { engine: AudioEngine; breakDown: () => void } => {
  let isBroken = false;
  const node: object = new Proxy(() => undefined, {
    get: (_target, key) => {
      if (isBroken) throw new Error('音訊裝置中斷');
      if (key === Symbol.toPrimitive) return () => 0;
      return key === 'state' ? 'running' : node;
    },
    set: () => true,
    apply: () => node,
  });
  return { engine: node as AudioEngine, breakDown: () => { isBroken = true; } };
};

const useEverything = (audio: GameAudio): void => {
  const world = makeSolo();
  audio.unlock();
  audio.setVolumes(1, 1);
  audio.setSuspended(true);
  audio.setRacePaused(true);
  audio.playSong('menu');
  audio.play('coin');
  audio.fanfare('trophy');
  const race = audio.createRaceSound(world, world.player!);
  world.events.emit({ type: 'coin', kart: world.player!.id });
  race.update(1 / 60);
  race.deny();
  race.dispose();
  // 配樂由計時器排程，不在遊戲的呼叫路徑上
  vi.advanceTimersByTime(500);
};

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  setVolumes.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('瀏覽器無法建立音訊時改為無聲，所有操作都不拋錯', () => {
  // Node 沒有 AudioContext，等同不支援音訊的瀏覽器
  const audio = new GameAudio(() => new AudioEngine(1, 1));
  expect(() => useEverything(audio)).not.toThrow();
  expect(warn).toHaveBeenCalledTimes(1);
});

test('播放途中故障不影響遊戲，只提醒一次，正常的功能繼續運作', () => {
  const audio = new GameAudio(brokenEngine);
  expect(() => useEverything(audio)).not.toThrow();
  expect(setVolumes).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledTimes(1);
});

test('比賽進行中音訊故障，事件與每幀更新都不拋錯', () => {
  const { engine, breakDown } = fragileEngine();
  const audio = new GameAudio(() => engine);
  const world = makeSolo();
  const kart = world.player!.id;
  const race = audio.createRaceSound(world, world.player!);
  const play = (): void => {
    world.events.emit({ type: 'coin', kart });
    race.update(1 / 60);
    race.deny();
  };
  play();
  expect(warn).not.toHaveBeenCalled();
  breakDown();
  expect(() => world.events.emit({ type: 'coin', kart })).not.toThrow();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(play).not.toThrow();
  expect(() => race.dispose()).not.toThrow();
});
