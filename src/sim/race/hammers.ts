import { clamp, loopDelta, mod } from '../../core/math';
import { hitKart } from '../kart/status';
import type { Track } from '../track/Track';
import type { RaceWorld } from './RaceWorld';

/** 定時落下的重錘。位置只由比賽時間決定，因此重播與幽靈車一致。 */
export interface Hammer {
  readonly s: number;
  readonly lateral: number;
  readonly halfWidth: number;
  readonly period: number;
  readonly phase: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** 一個週期內各階段開始的比例：抬起等待 → 預告 → 落下 → 停在地面 → 升回。 */
export const HAMMER_CYCLE = { warn: 0.42, fall: 0.62, down: 0.66, rise: 0.82 } as const;
export const HAMMER_HALF_LENGTH = 2.2;
/** 抬起時錘頭底部離地的高度。 */
export const HAMMER_RAISED = 9;
const HIT_HEIGHT = 3;
const KART_REACH = 0.8;

export const createHammers = (track: Track): Hammer[] =>
  (track.def.hammers ?? []).map(({ at, lane, halfWidth, period, phase }) => {
    const { main } = track;
    const s = main.distanceAt(at);
    const lateral = lane * main.hw[main.indexAt(s)];
    const p = { x: 0, y: 0, z: 0 };
    main.pointAt(s, lateral, p);
    return { s, lateral, halfWidth, period, phase, ...p };
  });

const cycleAt = ({ period, phase }: Hammer, time: number): number => mod(time / period + phase, 1);

/** 0 為完全抬起，1 為貼地。 */
export const hammerDrop = (hammer: Hammer, time: number): number => {
  const t = cycleAt(hammer, time);
  const { fall, down, rise } = HAMMER_CYCLE;
  if (t < fall) return 0;
  if (t < down) return ((t - fall) / (down - fall)) ** 2;
  return t < rise ? 1 : 1 - (t - rise) / (1 - rise);
};

/** 落下前的預告進度，0 為尚未開始。 */
export const hammerWarning = (hammer: Hammer, time: number): number =>
  clamp((cycleAt(hammer, time) - HAMMER_CYCLE.warn) / (HAMMER_CYCLE.fall - HAMMER_CYCLE.warn), 0, 1);

/** 此刻經過下方是否會被擊中；以錘頭實際高度判斷，與畫面一致。 */
export const isHammerDeadly = (hammer: Hammer, time: number): boolean =>
  (1 - hammerDrop(hammer, time)) * HAMMER_RAISED < HIT_HEIGHT;

export const updateHammers = (world: RaceWorld): void => {
  const { track, time } = world;
  for (const hammer of world.hammers) {
    if (!isHammerDeadly(hammer, time)) continue;
    for (const kart of world.karts) {
      const { cursor } = kart;
      if (cursor.ribbon !== track.main || Math.abs(loopDelta(hammer.s, cursor.s, track.length)) > HAMMER_HALF_LENGTH + KART_REACH) continue;
      if (Math.abs(cursor.lateral - hammer.lateral) > hammer.halfWidth + KART_REACH || Math.abs(kart.y - hammer.y) > HIT_HEIGHT) continue;
      hitKart(kart, -1, 'hazard', world);
    }
  }
};
