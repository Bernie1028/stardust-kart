import { expect, test } from 'vitest';
import { InputAssist } from '../src/app/InputAssist';
import { SIM_DT } from '../src/core/FixedLoop';
import { TRACKS } from '../src/data/tracks';
import { neutralInput, type KartInput } from '../src/sim/kart/Kart';
import { makeSolo, record } from './helpers';

const setup = (track = TRACKS[0]) => {
  const world = makeSolo(track);
  const player = world.player!;
  const assist = new InputAssist(world, player);
  const step = (input: Partial<KartInput>): KartInput => {
    const full = { ...neutralInput(), ...input };
    assist.apply(full, SIM_DT);
    world.step(SIM_DT, full);
    return full;
  };
  const wait = (seconds: number, input: Partial<KartInput> = {}): void => {
    for (let t = 0; t < seconds; t += SIM_DT) step(input);
  };
  return { world, player, assist, step, wait };
};

test('打滑結束前一刻按下的道具，恢復後自動使用並保留方向', () => {
  const { world, player, step, wait } = setup();
  const uses = record(world, 'itemUse');
  player.spinTime = 0.1;
  step({ useItem: true, aimBack: true });
  expect(uses).toHaveLength(0);
  let backward = false;
  for (let i = 0; i < 12; i++) backward = step({}).aimBack || backward;
  expect(uses).toHaveLength(1);
  expect(backward).toBe(true);
  wait(0.5);
  expect(uses).toHaveLength(1);
});

test('太早按下的道具不會在很久之後突然用掉', () => {
  const { world, player, step, wait } = setup();
  const uses = record(world, 'itemUse');
  player.spinTime = 1;
  step({ useItem: true });
  wait(1.5);
  expect(uses).toHaveLength(0);
});

test('輪盤停下前按下的道具，抽到後立刻使用', () => {
  const { world, player, step, wait } = setup();
  const uses = record(world, 'itemUse');
  player.items.length = 0;
  player.rouletteItem = 'turbo';
  player.rouletteTime = 0.12;
  expect(step({ useItem: true }).useItem).toBe(false);
  wait(0.3);
  expect(uses.map((e) => e.item)).toEqual(['turbo']);
});

test('沒有道具時回報無法使用，且只回報一次', () => {
  const { player, assist, step } = setup();
  player.items.length = 0;
  step({ useItem: true });
  expect(assist.denied).toBe(true);
  step({});
  expect(assist.denied).toBe(false);
});

/** 從跳台前出發，在離地前 lead 秒按一下甩尾。 */
const jump = (track: (typeof TRACKS)[number], lead: number, assisted: boolean) => {
  const run = (pressAt: number): { takeoff: number; tricks: number; hops: number } => {
    const { world, player, assist } = setup(track);
    const ramp = world.track.ramps[0];
    const at = { x: 0, y: 0, z: 0 };
    ramp.ribbon.pointAt(ramp.s - 12, ramp.lateral, at);
    player.place(at.x, at.y, at.z, ramp.ribbon.yawAt(ramp.s - 12));
    player.cursor.index = ramp.ribbon.indexAt(ramp.s - 12);
    world.track.updateCursor(player.cursor, at.x, at.y, at.z);
    player.speed = 31;
    const tricks = record(world, 'trick');
    const hops = record(world, 'hop');
    let takeoff = -1;
    for (let tick = 0; tick < 60; tick++) {
      const input = { ...neutralInput(), throttle: 1, drift: tick >= pressAt && tick < pressAt + 3 };
      if (assisted) assist.apply(input, SIM_DT);
      world.step(SIM_DT, input);
      if (takeoff < 0 && player.trickReady) takeoff = tick;
    }
    return { takeoff, tricks: tricks.length, hops: hops.length };
  };
  const { takeoff } = run(Infinity);
  expect(takeoff).toBeGreaterThan(0);
  return run(takeoff - Math.round(lead / SIM_DT));
};

test.each(TRACKS)('$name：在跳台上提早按甩尾也會做出特技，不會變成小跳', (track) => {
  expect(jump(track, 0.1, false).tricks).toBe(0);
  expect(jump(track, 0.1, true)).toMatchObject({ tricks: 1, hops: 0 });
});

test('在跳台上速度不夠、沒有飛起來時，仍會補上小跳', () => {
  const { world, player, step, wait } = setup();
  const ramp = world.track.ramps[0];
  const at = { x: 0, y: 0, z: 0 };
  ramp.ribbon.pointAt(ramp.s + 2, ramp.lateral, at);
  player.place(at.x, world.track.surfaceHeight(player.cursor), at.z, ramp.ribbon.yawAt(ramp.s + 2));
  player.cursor.index = ramp.ribbon.indexAt(ramp.s + 2);
  world.track.updateCursor(player.cursor, at.x, at.y, at.z);
  player.y = world.track.groundHeight(player.cursor);
  player.speed = 0;
  const hops = record(world, 'hop');
  step({ drift: true });
  expect(hops).toHaveLength(0);
  wait(0.6);
  expect(hops).toHaveLength(1);
});

test('平地上的小跳與甩尾不受影響', () => {
  const { world, player, step } = setup();
  const hops = record(world, 'hop');
  player.speed = 25;
  expect(step({ drift: true }).drift).toBe(true);
  expect(hops).toHaveLength(1);
});
