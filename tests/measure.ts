import { SIM_DT } from '../src/core/FixedLoop';
import { CHARACTERS } from '../src/data/characters';
import { TRACKS } from '../src/data/tracks';
import type { TrackDef } from '../src/data/types';
import { AiDriver } from '../src/sim/ai/AiDriver';
import { neutralInput } from '../src/sim/kart/Kart';
import { applyBoost, hitKart } from '../src/sim/kart/status';
import { TUNING } from '../src/sim/kart/tuning';
import type { RaceWorld } from '../src/sim/race/RaceWorld';
import { difficulty, makeSolo, makeWorld } from './helpers';

/** 手感與平衡的量測。同一把尺用在改動前後，也用在 balance.test.ts 的門檻。 */

const NORMAL = { ...difficulty('normal'), aiDrift: 1 };
const average = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);

/** 極速下打滿方向，行進方向的迴轉半徑，以及轉動達到 90% 所需秒數。 */
export const measureTurn = (boosted: boolean): { readonly radius: number; readonly response: number } => {
  const world = makeSolo();
  const kart = world.player!;
  const rates: number[] = [];
  const speed = TUNING.topSpeed * (boosted ? TUNING.boostSpeed : 1);
  for (let i = 0; i < 60; i++) {
    // 固定速度並留在路面中央，只觀察轉向本身
    const { yaw, moveYaw, steer } = kart;
    const p = { x: 0, y: 0, z: 0 };
    world.track.main.pointAt(20, 0, p);
    kart.place(p.x, p.y, p.z, yaw);
    kart.moveYaw = moveYaw;
    kart.steer = steer;
    kart.speed = speed;
    kart.pushX = kart.pushZ = 0;
    if (boosted) applyBoost(kart, 'item', 1, world);
    world.step(SIM_DT, { ...neutralInput(), throttle: 1, steer: 1 });
    rates.push(Math.abs(Math.atan2(Math.sin(kart.moveYaw - moveYaw), Math.cos(kart.moveYaw - moveYaw))) / SIM_DT);
  }
  const steady = rates[rates.length - 1];
  return { radius: speed / steady, response: (rates.findIndex((r) => r >= steady * 0.9) + 1) * SIM_DT };
};

const drive = (track: TrackDef, seconds: number, onTick: (world: RaceWorld, tick: number) => void): RaceWorld => {
  const world = makeWorld({ grid: [CHARACTERS[1]], playerIndex: 0, seed: 2 }, track);
  const driver = new AiDriver(world.player!, world, NORMAL);
  const input = neutralInput();
  for (let tick = 0; tick < seconds / SIM_DT && !world.player!.finished; tick++) {
    driver.think(input, SIM_DT);
    input.useItem = false;
    onTick(world, tick);
    world.step(SIM_DT, input);
  }
  return world;
};

/** 同一位車手被擊中與沒被擊中，8 秒後落後的距離換算成秒。 */
export const measureHitCost = (): number =>
  average(TRACKS.flatMap((track) => [12, 18, 24].map((at) => {
    const clean = drive(track, at + 8, () => undefined).player!.progress;
    const struck = drive(track, at + 8, (world, tick) => {
      if (tick === Math.round(at / SIM_DT)) hitKart(world.player!, -1, 'disc', world);
    }).player!.progress;
    return (clean - struck) / TUNING.topSpeed;
  })));

/** 全程持有滿額金幣，比沒有金幣快多少比例。 */
export const measureCoinValue = (): number =>
  average(TRACKS.map((track) => {
    const finish = (coins: number): number => drive(track, 300, (world) => { world.player!.coins = coins; }).player!.finishTime;
    return 1 - finish(TUNING.coinMax) / finish(0);
  }));

export interface RaceStats {
  readonly cometGain: number;
  readonly comets: number;
  readonly coinsHeld: number;
  readonly hitsPerKart: number;
  /** 後段班（第 5 名以後）抽道具時與第一名的距離。 */
  readonly gaps: readonly number[];
  readonly spread: number;
}

/** 全 AI 比賽的統計。 */
export const measureRaces = (seeds: readonly number[]): RaceStats => {
  const gains: number[] = [];
  const coins: number[] = [];
  const gaps: number[] = [];
  const spreads: number[] = [];
  let hits = 0;
  let races = 0;
  for (const track of TRACKS) for (const seed of seeds) {
    const world = makeWorld({ seed }, track);
    const running = new Map<number, number>();
    world.events.on('hit', () => { hits++; });
    world.events.on('itemUse', ({ kart, item }) => { if (item === 'comet') running.set(kart, world.karts[kart].rank); });
    world.events.on('itemBox', ({ kart }) => {
      if (world.karts[kart].rank >= 5) gaps.push(world.standings[0].progress - world.karts[kart].progress);
    });
    for (let tick = 0; world.phase !== 'finished' && tick < 400 / SIM_DT; tick++) {
      world.step(SIM_DT, neutralInput());
      for (const [id, rank] of running) {
        if (world.karts[id].comet > 0) continue;
        gains.push(rank - world.karts[id].rank);
        running.delete(id);
      }
      if (world.phase === 'racing' && tick % 60 === 0) coins.push(...world.karts.filter((k) => !k.finished).map((k) => k.coins));
    }
    const times = world.results().map((r) => r.time);
    spreads.push(times[7] - times[0]);
    races++;
  }
  return { cometGain: average(gains), comets: gains.length / races, coinsHeld: average(coins), hitsPerKart: hits / races / 8, gaps: gaps.sort((a, b) => a - b), spread: average(spreads) };
};
