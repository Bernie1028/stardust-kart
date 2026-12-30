import { describe, expect, test, vi } from 'vitest';
import { createDemoGhost } from '../src/app/demoGhost';
import { ghostTarget } from '../src/app/ghostTarget';
import { medalFor, nextMedal, timeTrialGoal, type GhostChoice } from '../src/app/medals';
import { GHOST_STRIDE, recordVersion } from '../src/app/SaveData';
import { SIM_DT } from '../src/core/FixedLoop';
import { CHARACTERS } from '../src/data/characters';
import { MEDAL_TIMES } from '../src/data/medals';
import { TRACKS } from '../src/data/tracks';
import type { TrackDef } from '../src/data/types';
import { AiDriver } from '../src/sim/ai/AiDriver';
import { neutralInput } from '../src/sim/kart/Kart';
import { difficulty, makeWorld } from './helpers';

const [CORAL] = TRACKS;
const LIMIT = MEDAL_TIMES[CORAL.id];
const each = TRACKS.map((t) => [t.name, t] as const);

describe('獎牌判定', () => {
  test('剛好達標也算，未達銅牌則沒有', () => {
    expect([LIMIT.gold, LIMIT.silver, LIMIT.bronze, LIMIT.bronze + 0.001, undefined].map((t) => medalFor(CORAL.id, t))).toEqual(['gold', 'silver', 'bronze', null, null]);
  });

  test('下一個目標依序為銅、銀、金，金牌後沒有目標', () => {
    expect([undefined, LIMIT.bronze, LIMIT.silver, LIMIT.gold].map((t) => nextMedal(CORAL.id, t))).toEqual(['bronze', 'silver', 'gold', null]);
  });

  test('結算時說明還差幾秒，拿到金牌則祝賀', () => {
    expect(timeTrialGoal(CORAL.id, LIMIT.silver + 1.234, undefined)).toBe('再快 1.234 秒就能拿到銀牌');
    expect(timeTrialGoal(CORAL.id, LIMIT.gold, undefined)).toBe('已達成金牌，挑戰更快的自己吧！');
  });

  test('這次跑得比以前慢時，目標仍以最佳紀錄為準', () => {
    expect(timeTrialGoal(CORAL.id, LIMIT.bronze + 5, LIMIT.silver)).toBe('下一個目標：金牌，1:32 內完成');
  });
});

describe('幽靈車選擇', () => {
  const own = { character: 'kiro', time: 95, version: 'x', frames: [] };
  const target = (choice: GhostChoice, data: typeof own | null, bestTime?: number) => ghostTarget(CORAL, { choice, own: data, bestTime });

  test('預設追自己的紀錄，沒有紀錄或玩家指定時用示範車', () => {
    expect(target('own', own, 95)).toEqual({ data: own, pace: 1, medal: null });
    expect(target('own', null)?.medal).toBe('bronze');
    expect(target('demo', own, 95)?.medal).toBe('gold');
    expect(target('demo', own, LIMIT.gold)?.medal).toBe('gold');
  });

  test('示範車算不出來時沒有幽靈車，但不會中斷比賽', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(ghostTarget(CORAL, { choice: 'own', own: null, bestTime: undefined }, () => { throw new Error('x'); })).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});

describe('示範幽靈車', () => {
  test.each(each)('%s：全程不失誤，並剛好在目標時間抵達', (_name, track) => {
    const { data, pace, falls } = createDemoGhost(track, 'silver');
    expect(falls).toBe(0);
    expect(data.version).toBe(recordVersion(track));
    expect(data.time / pace).toBeCloseTo(MEDAL_TIMES[track.id].silver, 6);
    expect(data.frames.length / GHOST_STRIDE).toBeGreaterThan(data.time * 10 - 2);
    // 走線取自真實成績，速度不能差太多，否則看起來像慢動作或快轉
    expect(createDemoGhost(track, 'gold').pace).toBeLessThan(1.05);
    expect(createDemoGhost(track, 'bronze').pace).toBeGreaterThan(0.8);
  });

  test('銅牌示範車比金牌慢，同一賽道不重複計算', () => {
    const bronze = createDemoGhost(CORAL, 'bronze');
    const gold = createDemoGhost(CORAL, 'gold');
    expect(bronze.pace).toBeLessThan(gold.pace);
    expect(bronze.data).toBe(gold.data);
  });
});

interface Driver { readonly aiSkill: number; readonly aiDrift: number; readonly goodStart: boolean }
const BEGINNER: Driver = { aiSkill: 0.3, aiDrift: 0, goodStart: false };
const LEARNER: Driver = { aiSkill: 0.4, aiDrift: 0.6, goodStart: false };
const EXPERT: Driver = { aiSkill: 1, aiDrift: 1, goodStart: true };

/** 每位角色各跑一次的完賽時間，依角色順序。 */
const timesOf = (track: TrackDef, { aiSkill, aiDrift, goodStart }: Driver, attempt = 1): number[] =>
  CHARACTERS.map((character, i) => {
    const world = makeWorld({ grid: [character], playerIndex: 0, mode: 'timeTrial', seed: attempt * 10 + i }, track);
    const player = world.player!;
    const driver = new AiDriver(player, world, { ...difficulty('normal'), aiSkill, aiDrift });
    const input = neutralInput();
    for (let t = 0; t < 300 && !player.finished; t += SIM_DT) {
      driver.think(input, SIM_DT);
      if (world.phase === 'countdown') input.throttle = goodStart && world.countdown < 0.6 ? 1 : 0;
      world.step(SIM_DT, input);
    }
    return player.finished ? player.finishTime : Infinity;
  });

/** 改了手感或賽道後若失敗，表示門檻已不符合實際，請重訂 data/medals.ts。 */
describe.each(each)('%s 的門檻符合實際程度', (_name, track) => {
  const { gold, silver, bronze } = MEDAL_TIMES[track.id];
  const sorted = (times: number[]): number[] => [...times].sort((a, b) => a - b);

  test('不會甩尾也有機會拿銅牌，但拿不到銀牌', () => {
    const times = sorted(timesOf(track, BEGINNER));
    expect(times[0]).toBeLessThanOrEqual(bronze);
    expect(times[0]).toBeGreaterThan(silver);
  });

  test('學會甩尾就能拿銀牌，拿不到金牌', () => {
    const times = sorted(timesOf(track, LEARNER));
    expect(times[2]).toBeLessThanOrEqual(silver);
    expect(times.at(-1)).toBeLessThanOrEqual(bronze);
    expect(times[0]).toBeGreaterThan(gold);
  });

  test('熟練車手多試幾次，每個角色都能拿金牌', () => {
    const attempts = [1, 2, 3, 4, 5, 6].map((attempt) => timesOf(track, EXPERT, attempt));
    CHARACTERS.forEach((character, i) => expect(Math.min(...attempts.map((times) => times[i])), character.name).toBeLessThanOrEqual(gold));
  });
});
