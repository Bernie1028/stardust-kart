import { expect, test } from 'vitest';
import { PlaybackKeeper, type Playback } from '../src/audio/PlaybackKeeper';

/** 可由測試任意打斷的音訊裝置。 */
class FakePlayback implements Playback {
  state = 'suspended';
  currentTime = 0;
  isFrozen = false;
  canResume = true;
  resumes = 0;
  suspends = 0;
  resume(): Promise<void> {
    this.resumes++;
    if (!this.canResume) return Promise.reject(new Error('裝置忙碌'));
    this.state = 'running';
    this.isFrozen = false;
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.suspends++;
    this.state = 'suspended';
    return Promise.resolve();
  }
}

const setup = (): { device: FakePlayback; keeper: PlaybackKeeper; run: (seconds: number) => Promise<void> } => {
  const device = new FakePlayback();
  let clock = 0;
  const keeper = new PlaybackKeeper(device, () => clock);
  const run = async (seconds: number): Promise<void> => {
    for (let t = 0; t < seconds; t += 0.06) {
      clock += 60;
      if (device.state === 'running' && !device.isFrozen) device.currentTime += 0.06;
      keeper.tick();
      await Promise.resolve();
      await Promise.resolve();
    }
  };
  return { device, keeper, run };
};

test('玩家第一次操作之前不嘗試播放', async () => {
  const { device, run } = setup();
  await run(3);
  expect(device.resumes).toBe(0);
});

test.each(['suspended', 'interrupted'])('遊玩中被系統打斷（%s）時自動恢復，不需要玩家按鍵', async (state) => {
  const { device, keeper, run } = setup();
  keeper.unlock();
  await run(1);
  device.state = state;
  await run(1);
  expect(device.state).toBe('running');
});

test('裝置一直忙碌時以固定間隔重試，恢復後立即出聲', async () => {
  const { device, keeper, run } = setup();
  keeper.unlock();
  await run(1);
  Object.assign(device, { state: 'interrupted', canResume: false, resumes: 0 });
  await run(5);
  expect(device.resumes).toBeGreaterThan(5);
  expect(device.resumes).toBeLessThan(15);
  device.canResume = true;
  await run(1);
  expect(device.state).toBe('running');
});

test('顯示播放中但時間不再前進時重新啟動', async () => {
  const { device, keeper, run } = setup();
  keeper.unlock();
  await run(1);
  device.isFrozen = true;
  await run(3);
  expect(device.suspends).toBe(1);
  expect(device.isFrozen).toBe(false);
  expect(device.state).toBe('running');
});

test('離開頁面時保持靜音，回來後才恢復', async () => {
  const { device, keeper, run } = setup();
  keeper.unlock();
  await run(1);
  keeper.setActive(false);
  await run(3);
  keeper.unlock();
  expect(device.state).toBe('suspended');
  keeper.setActive(true);
  await run(0.1);
  expect(device.state).toBe('running');
});

test('離開頁面後系統自行恢復播放時，重新靜音', async () => {
  const { device, keeper, run } = setup();
  keeper.unlock();
  await run(1);
  keeper.setActive(false);
  device.state = 'running';
  await run(1);
  expect(device.state).toBe('suspended');
});

test('重新啟動途中離開頁面，不會在背景出聲', async () => {
  const { device, keeper, run } = setup();
  keeper.unlock();
  await run(1);
  let finish = (): void => undefined;
  device.suspend = () => new Promise((resolve) => {
    finish = () => { device.state = 'suspended'; resolve(); };
  });
  device.isFrozen = true;
  await run(2);
  device.resumes = 0;
  keeper.setActive(false);
  finish();
  await run(1);
  expect(device.resumes).toBe(0);
});

test('正常播放時不重啟', async () => {
  const { device, keeper, run } = setup();
  keeper.unlock();
  await run(20);
  expect([device.resumes, device.suspends]).toEqual([1, 0]);
});
