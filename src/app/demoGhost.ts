import { SIM_DT } from '../core/FixedLoop';
import { characterById } from '../data/characters';
import { DIFFICULTIES } from '../data/difficulty';
import { MEDAL_TIMES } from '../data/medals';
import type { CupId, TrackDef } from '../data/types';
import { AiDriver } from '../sim/ai/AiDriver';
import { neutralInput } from '../sim/kart/Kart';
import { TUNING } from '../sim/kart/tuning';
import { RaceWorld } from '../sim/race/RaceWorld';
import { GhostRecorder } from './GhostRecorder';
import { recordVersion, type GhostData } from './SaveData';

const DRIVER = 'kiro';
/** 電腦車手偶爾會掉落，最多試這麼多趟，取第一趟沒有失誤的。 */
const ATTEMPTS = 8;
const TIME_LIMIT = 300;
/** 起跑前幾秒踩油門，取完美時機的中間。 */
const PERFECT_START = (TUNING.startPerfect[0] + TUNING.startPerfect[1]) / 2;

interface DemoRun {
  readonly data: GhostData;
  readonly falls: number;
}

export interface DemoGhost extends DemoRun {
  /** 播放速度；調成剛好在獎牌時間抵達終點，跟上它就能拿牌。 */
  readonly pace: number;
}

/** 由熟練的電腦車手即時跑出走線（桌面每趟約 50 毫秒），改手感或賽道後不必重錄。 */
const simulate = (track: TrackDef, seed: number): DemoRun => {
  const difficulty = { ...DIFFICULTIES.find((d) => d.id === 'normal')!, aiSkill: 1, aiDrift: 1 };
  const world = new RaceWorld({ track, difficulty, grid: [characterById(DRIVER)], playerIndex: 0, mode: 'timeTrial', seed });
  const kart = world.player!;
  const driver = new AiDriver(kart, world, difficulty);
  const recorder = new GhostRecorder(recordVersion(track));
  const input = neutralInput();
  let falls = 0;
  world.events.on('fall', () => { falls++; });
  while (!kart.finished && world.time < TIME_LIMIT) {
    driver.think(input, SIM_DT);
    // 倒數時抓準時機踩油門，示範完美起跑
    if (world.phase === 'countdown') input.throttle = world.countdown <= PERFECT_START ? 1 : 0;
    world.step(SIM_DT, input);
    if (!kart.finished) recorder.record(kart, world.time);
  }
  if (!kart.finished) throw new Error(`示範車未能跑完：${track.id}`);
  return { data: recorder.finish(kart), falls };
};

const cleanRun = (track: TrackDef): DemoRun => {
  let best = simulate(track, 1);
  for (let seed = 2; seed <= ATTEMPTS && best.falls > 0; seed++) {
    const next = simulate(track, seed);
    if (next.falls < best.falls) best = next;
  }
  return best;
};

const runs = new Map<string, DemoRun>();

export const createDemoGhost = (track: TrackDef, medal: CupId): DemoGhost => {
  const run = runs.get(track.id) ?? cleanRun(track);
  runs.set(track.id, run);
  return { ...run, pace: run.data.time / MEDAL_TIMES[track.id][medal] };
};
