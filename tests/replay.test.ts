import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { SIM_DT } from '../src/core/FixedLoop';
import { TRACKS } from '../src/data/tracks';
import type { KartInput } from '../src/sim/kart/Kart';
import type { RaceWorld } from '../src/sim/race/RaceWorld';
import { makeWorld } from './helpers';

/**
 * 重播比對：固定種子與輸入腳本，車輛軌跡必須與基準檔一致。
 * 移植到其他引擎時，以同一份 fixtures/replay.json 驗證手感沒有走樣。
 * 刻意調整手感後更新基準：UPDATE_REPLAY=1 npx vitest run tests/replay.test.ts
 */
const FIXTURE = 'tests/fixtures/replay.json';
const TOLERANCE = 0.05;
const SECONDS = 20;
const SAMPLE_EVERY = 60;

/** 輸入腳本只依賴時間，任何語言都能重現。 */
const scriptedInput = (tick: number): KartInput => {
  const t = tick * SIM_DT;
  return {
    throttle: t > 2.9 ? 1 : 0,
    brake: 0,
    steer: Math.sin(t * 0.9) * 0.6,
    drift: t % 5 > 3,
    useItem: tick % 240 === 0,
    aimBack: false,
  };
};

const simulate = (world: RaceWorld): number[][] => {
  const samples: number[][] = [];
  for (let tick = 0; tick < SECONDS * 60; tick++) {
    world.step(SIM_DT, scriptedInput(tick));
    if (tick % SAMPLE_EVERY === 0) {
      samples.push(world.karts.flatMap((k) => [k.x, k.y, k.z, k.speed].map((v) => Math.round(v * 1000) / 1000)));
    }
  }
  return samples;
};

const simulateAll = (): Record<string, number[][]> =>
  Object.fromEntries(TRACKS.map((track) => [track.id, simulate(makeWorld({ playerIndex: 7, seed: 42 }, track))]));

test('相同種子與輸入得到相同軌跡', () => {
  expect(simulateAll()).toEqual(simulateAll());
});

test('軌跡與基準檔一致', () => {
  const actual = simulateAll();
  if (process.env.UPDATE_REPLAY) writeFileSync(FIXTURE, JSON.stringify(actual));
  expect(existsSync(FIXTURE), '缺少基準檔，請先執行 UPDATE_REPLAY=1').toBe(true);
  const expected = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Record<string, number[][]>;
  for (const [id, frames] of Object.entries(expected)) {
    frames.forEach((frame, second) => frame.forEach((value, i) => {
      expect(Math.abs(actual[id][second][i] - value), `${id} 第 ${second} 秒 欄位 ${i}`).toBeLessThan(TOLERANCE);
    }));
  }
});
