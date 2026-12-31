import { clamp, inverseLerp, loopDelta, mod } from '../../core/math';
import { Rng } from '../../core/Rng';
import type { Kart } from '../kart/Kart';
import { cancelDrift } from '../kart/status';
import { TUNING } from '../kart/tuning';
import type { Ribbon } from '../track/Ribbon';
import type { Track } from '../track/Track';
import type { BurrowDef } from '../../data/types';
import type { RaceWorld } from './RaceWorld';

export type AnimalKind = 'cow' | 'groundhog';

/**
 * 路上的動物。出現的時間與位置由種子決定，看起來隨機，但相同種子的比賽完全相同；
 * 計時挑戰固定種子，每次遇到的都一樣，成績才能互相比較。
 */
export interface Animal {
  readonly kind: AnimalKind;
  /** 所在的路線。 */
  readonly ribbon: Ribbon;
  s: number;
  lateral: number;
  /** 乳牛行走的橫向方向；停下時為 0。 */
  walking: -1 | 0 | 1;
  /** 土撥鼠探出洞口的程度，0 為完全在地下；乳牛固定為 1。 */
  raised: number;
  /** 土堆的大小，在土撥鼠探頭前先隆起作為預告。 */
  mound: number;
  /** 被道具打到後，受驚嚇的剩餘秒數。 */
  startled: number;
  x: number; y: number; z: number;
  prevX: number; prevY: number; prevZ: number;
}

interface Schedule {
  readonly animal: Animal;
  /** 依比賽時間更新位置與狀態。 */
  readonly update: (time: number) => void;
  /** 被撞到後的反應。 */
  readonly startle: (time: number) => void;
}

/** Q 版體型：乳牛背高約 1.9 公尺、身長 2.8 公尺；土撥鼠站立約 1.45 公尺。比實際大，全速行駛時才能在一秒前看清楚。 */
export const COW = { halfLength: 1.4, halfWidth: 0.75, height: 1.9, speed: 1.7 } as const;
export const GROUNDHOG = { radius: 0.5, height: 1.35 } as const;
/** 乳牛在路肩外這麼遠的草地上休息。 */
const PASTURE = 6.5;
/** 土撥鼠一次出現的時間表（秒）：土堆隆起 → 探頭 → 停留 → 縮回。 */
const POP = { warn: 2, rise: 0.25, stay: 3.4, sink: 0.3 } as const;
const POP_TOTAL = POP.warn + POP.rise + POP.stay + POP.sink;
/** 被撞後土堆在這段時間內塌平。 */
const MOUND_SETTLE = 0.6;
/** 洞口在泥土岔路上的橫向範圍（占路寬的比例）。 */
const BURROW_LANE = 0.6;
/** 洞口離磚路邊緣的距離：土堆完全在草地上，切彎壓上草地的車才會撞到。 */
const VERGE = [1.8, 2.6] as const;
/** 撞到後無法操作的時間。 */
export const STOP_TIME = 0.7;
/** 被道具打到後受驚嚇的時間。 */
export const STARTLE_TIME = 0.6;
/** 低於這個車速只會被擋住，不算撞上。 */
const MIN_IMPACT = 5;
const KART_REACH = 0.85;
/** 停在牛旁邊的車會被慢慢擠向牛的後方（公尺／秒），不會一直卡住。 */
const NUDGE = 2.5;

const randomFor = (seed: number, id: number, cycle: number): Rng => new Rng(Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(id + 1, 0x85ebca6b) ^ Math.imul(cycle + 7, 0xc2b2ae35));

const newAnimal = (kind: AnimalKind, ribbon: Ribbon, s: number): Animal =>
  ({ kind, ribbon, s, lateral: 0, walking: 0, raised: 1, mound: 0, startled: 0, x: 0, y: 0, z: 0, prevX: 0, prevY: 0, prevZ: 0 });

/** 每個週期在隨機時刻由一側走到另一側，下個週期再走回來。 */
const cowSchedule = (track: Track, at: number, period: number, seed: number, id: number): Schedule => {
  const { main } = track;
  const s = main.distanceAt(at);
  const i = main.indexAt(s);
  const reach = main.hw[i] + main.shoulder + PASTURE;
  const duration = (reach * 2) / COW.speed;
  const first = randomFor(seed, id, -1).chance(0.5) ? 1 : -1;
  const animal = newAnimal('cow', main, s);
  const update = (time: number): void => {
    const cycle = Math.floor(time / period);
    const from = cycle % 2 === 0 ? first : -first;
    const start = randomFor(seed, id, cycle).next() * Math.max(0, period - duration);
    const progress = clamp((time - cycle * period - start) / duration, 0, 1);
    animal.lateral = from * reach * (1 - progress * 2);
    animal.walking = progress > 0 && progress < 1 ? (-from as 1 | -1) : 0;
  };
  return { animal, update, startle: () => undefined };
};

/** 每個週期在路段內隨機挑一處探頭。 */
const groundhogSchedule = (track: Track, burrow: BurrowDef, seed: number, id: number): Schedule => {
  const { from, to, period } = burrow;
  const ribbon = 'branch' in burrow ? track.branches[burrow.branch].ribbon : track.main;
  const [fromS, toS] = [ribbon.distanceAt(from), ribbon.distanceAt(to)];
  const animal = newAnimal('groundhog', ribbon, fromS);
  let hiddenCycle = -1;
  let hiddenAt = 0;
  const update = (time: number): void => {
    const cycle = Math.floor(time / period);
    const rng = randomFor(seed, id, cycle);
    const start = rng.next() * (period - POP_TOTAL);
    animal.s = rng.range(fromS, toS);
    const hw = ribbon.hw[ribbon.indexAt(animal.s)];
    animal.lateral = 'side' in burrow ? burrow.side * (hw + rng.range(...VERGE)) : rng.range(-BURROW_LANE, BURROW_LANE) * hw;
    const t = time - cycle * period - start;
    const sinking = POP.warn + POP.rise + POP.stay;
    animal.mound = Math.min(inverseLerp(0, POP.warn * 0.6, t), 1 - inverseLerp(POP_TOTAL - 0.15, POP_TOTAL, t));
    if (hiddenCycle === cycle) animal.mound *= 1 - inverseLerp(0, MOUND_SETTLE, time - hiddenAt);
    animal.raised = hiddenCycle === cycle ? 0 : Math.min(inverseLerp(POP.warn, POP.warn + POP.rise, t), 1 - inverseLerp(sinking, POP_TOTAL, t));
  };
  return { animal, update, startle: (time) => { [hiddenCycle, hiddenAt] = [Math.floor(time / period), time]; } };
};

/** 依賽道資料建立動物，並在每一步更新位置與碰撞。 */
export class Animals {
  readonly list: readonly Animal[];
  private readonly schedules: readonly Schedule[];

  constructor(track: Track, seed: number) {
    const { crossings = [], burrows = [] } = track.def;
    this.schedules = [
      ...crossings.map(({ at, period }, i) => cowSchedule(track, at, period, seed, i)),
      ...burrows.map((burrow, i) => groundhogSchedule(track, burrow, seed, 100 + i)),
    ];
    this.list = this.schedules.map(({ animal }) => animal);
    // 第二次是為了讓前一刻的位置與目前相同
    this.move(0);
    this.move(0);
  }

  update(world: RaceWorld, dt: number): void {
    this.move(world.time);
    for (const { animal, startle } of this.schedules) {
      animal.startled = Math.max(0, animal.startled - dt);
      if (!isExposed(animal)) continue;
      for (const kart of world.karts) {
        if (!isTouching(kart, animal, world)) continue;
        if (kart.shield > 0) breakShield(kart, world);
        else if (animal.kind === 'cow') stopAtCow(kart, animal, world, dt);
        else stopKart(kart, animal, world);
        startle(world.time);
      }
    }
  }

  /** 道具在 point 處、半徑 radius 內是否碰到動物。 */
  isStruckBy(point: Point, radius: number): boolean {
    return this.list.some((animal) => isExposed(animal) && isWithin(animal, point, radius));
  }

  /** 驚嚇範圍內的動物：土撥鼠縮回洞裡，乳牛跳一下後繼續走。回傳是否打到。 */
  strike(point: Point, radius: number, { time, events }: RaceWorld): boolean {
    let isHit = false;
    for (const { animal, startle } of this.schedules) {
      if (!isExposed(animal) || !isWithin(animal, point, radius)) continue;
      isHit = true;
      startle(time);
      // 已經跳起時不重來，動作才不會中斷
      if (animal.startled === 0) animal.startled = STARTLE_TIME;
      events.emit({ type: 'animalHit', kind: animal.kind, x: animal.x, y: animal.y + sizeOf(animal).height / 2, z: animal.z });
    }
    return isHit;
  }

  private move(time: number): void {
    for (const { animal, update } of this.schedules) {
      animal.prevX = animal.x;
      animal.prevY = animal.y;
      animal.prevZ = animal.z;
      update(time);
      animal.ribbon.pointAt(animal.s, animal.lateral, animal);
    }
  }
}

/** 乳牛在 time 時的橫向位置估計，供對手預判。 */
export const lateralAfter = ({ lateral, walking }: Animal, seconds: number): number => lateral + walking * COW.speed * seconds;

interface Point { readonly x: number; readonly y: number; readonly z: number }

const sizeOf = ({ kind }: Animal): { readonly height: number } => (kind === 'cow' ? COW : GROUNDHOG);

/** 探出洞口才碰得到。 */
const isExposed = ({ raised }: Animal): boolean => raised >= 0.5;

/** 與動物表面的距離是否小於 radius；牛橫著走，以長方形計算。 */
const isWithin = (animal: Animal, { x, y, z }: Point, radius: number): boolean => {
  const over = Math.max(y - animal.y - sizeOf(animal).height, animal.y - y, 0);
  if (over >= radius) return false;
  const [dx, dz] = [x - animal.x, z - animal.z];
  if (animal.kind === 'groundhog') return Math.hypot(Math.max(0, Math.hypot(dx, dz) - GROUNDHOG.radius), over) < radius;
  const i = animal.ribbon.indexAt(animal.s);
  const [tx, tz] = [animal.ribbon.tx[i], animal.ribbon.tz[i]];
  const along = Math.max(0, Math.abs(dx * tx + dz * tz) - COW.halfWidth);
  const across = Math.max(0, Math.abs(dz * tx - dx * tz) - COW.halfLength);
  return Math.hypot(along, across, over) < radius;
};

const isTouching = (kart: Kart, animal: Animal, { track }: RaceWorld): boolean => {
  if (kart.untouchable || kart.falling || kart.cursor.ribbon !== animal.ribbon) return false;
  const isCow = animal.kind === 'cow';
  if (kart.y - animal.y > (isCow ? COW.height : GROUNDHOG.height)) return false;
  const along = Math.abs(loopDelta(animal.s, kart.cursor.s, track.length));
  const across = Math.abs(kart.cursor.lateral - animal.lateral);
  if (!isCow) return Math.hypot(along, across) < GROUNDHOG.radius + KART_REACH;
  // 牛橫著走，身長沿著路面橫向
  return along < COW.halfWidth + TUNING.radius && across < COW.halfLength + KART_REACH;
};

const breakShield = (kart: Kart, { events }: RaceWorld): void => {
  kart.shield = 0;
  kart.invulnerable = 0.8;
  events.emit({ type: 'shieldBreak', kart: kart.id });
};

/** 撞上後立刻停住，短暫無法操作；不打滑也不掉金幣。 */
const stopKart = (kart: Kart, animal: Animal, { events }: RaceWorld): void => {
  const isImpact = Math.abs(kart.speed) > MIN_IMPACT;
  kart.speed = 0;
  if (!isImpact) return;
  cancelDrift(kart);
  kart.boostTime = 0;
  kart.held = STOP_TIME;
  events.emit({ type: 'hit', kart: kart.id, by: -1, cause: animal.kind });
};

const stopAtCow = (kart: Kart, animal: Animal, world: RaceWorld, dt: number): void => {
  const { main } = world.track;
  const { index } = kart.cursor;
  const [tx, tz] = [main.tx[index], main.tz[index]];
  const along = loopDelta(animal.s, kart.cursor.s, world.track.length);
  const side = along < 0 ? -1 : 1;
  const push = side * (COW.halfWidth + TUNING.radius) - along;
  const heading = Math.sin(kart.moveYaw) * tx + Math.cos(kart.moveYaw) * tz;
  // 右方為 (-tz, tx)
  const nudge = -(animal.walking || Math.sign(animal.lateral) || 1) * NUDGE * dt;
  kart.x += tx * push - tz * nudge;
  kart.z += tz * push + tx * nudge;
  world.track.updateCursor(kart.cursor, kart.x, kart.y, kart.z);
  // 正在離開牛的車不受影響
  if (heading * kart.speed * side < 0) stopKart(kart, animal, world);
};

/** 是否在乳牛行走與休息的範圍內，供場景物件避開。 */
export const isOnCowPath = ({ def, main }: Track, x: number, z: number, margin: number): boolean =>
  (def.crossings ?? []).some(({ at }) => {
    const s = main.distanceAt(at);
    const i = main.indexAt(s);
    const [dx, dz] = [x - main.px[i], z - main.pz[i]];
    const reach = main.hw[i] + main.shoulder + PASTURE + COW.halfLength + margin;
    return Math.abs(dx * main.tx[i] + dz * main.tz[i]) < CROSSING_HALF_WIDTH + margin && Math.abs(dz * main.tx[i] - dx * main.tz[i]) < reach;
  });

/** 圍欄在這段距離內留出牛走的開口。 */
export const CROSSING_HALF_WIDTH = 3;

export const isAtCrossing = ({ def, main, length }: Track, s: number, margin = CROSSING_HALF_WIDTH): boolean =>
  (def.crossings ?? []).some(({ at }) => Math.abs(loopDelta(main.distanceAt(at), mod(s, length), length)) < margin);
