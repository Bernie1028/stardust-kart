import { TAU } from '../../core/math';
import { startRoulette } from '../items/ItemSystem';
import type { Kart } from '../kart/Kart';
import { hitKart } from '../kart/status';
import { TUNING } from '../kart/tuning';
import type { Ribbon } from '../track/Ribbon';
import type { Track } from '../track/Track';
import type { RaceWorld } from './RaceWorld';

export interface Pickup {
  readonly kind: 'box' | 'coin';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly ribbon: Ribbon;
  readonly s: number;
  readonly lateral: number;
  /** 大於 0 表示已被拿走，正在等待重生。 */
  cooldown: number;
}

export interface Hazard {
  readonly s: number;
  readonly amplitude: number;
  readonly period: number;
  readonly phase: number;
  lateral: number;
  x: number; y: number; z: number;
  prevX: number; prevY: number; prevZ: number;
}

const BOX_RESPAWN = 2.5;
const COIN_RESPAWN = 14;
const COIN_SPACING = 3.4;
const PICKUP_REACH = { box: 2.3, coin: 1.9 } as const;
const HAZARD_REACH = 2.1;
const VERTICAL_REACH = 3;

export const createPickups = (track: Track): Pickup[] => {
  const pickups: Pickup[] = [];
  const add = (kind: Pickup['kind'], ribbon: Ribbon, s: number, lateral: number, height: number): void => {
    const p = { x: 0, y: 0, z: 0 };
    ribbon.pointAt(s, lateral, p);
    const ramp = track.ramps.find((r) => r.ribbon === ribbon && s >= r.s && s <= r.s + r.length + 14);
    pickups.push({ kind, x: p.x, y: p.y + height + (ramp ? ramp.height : 0), z: p.z, ribbon, s: ribbon.wrapS(s), lateral, cooldown: 0 });
  };
  for (const row of track.def.itemRows) {
    const ribbon = track.ribbonOf(row.branch);
    const s = ribbon.distanceAt(row.at);
    for (const lane of row.lanes) add('box', ribbon, s, lane * ribbon.hw[ribbon.indexAt(s)], 1.1);
  }
  for (const row of track.def.coinRows) {
    const ribbon = track.ribbonOf(row.branch);
    const s = ribbon.distanceAt(row.at);
    for (let i = 0; i < row.count; i++) {
      add('coin', ribbon, s + i * COIN_SPACING, row.lane * ribbon.hw[ribbon.indexAt(s)], 0.8);
    }
  }
  return pickups;
};

export const createHazards = (track: Track): Hazard[] =>
  track.def.hazards.map((def) => {
    const s = track.main.distanceAt(def.at);
    return {
      s, amplitude: def.span * track.main.hw[track.main.indexAt(s)], period: def.period, phase: def.phase,
      lateral: 0, x: 0, y: 0, z: 0, prevX: 0, prevY: 0, prevZ: 0,
    };
  });

const near = (kart: Kart, p: { x: number; y: number; z: number }, reach: number): boolean => {
  const dx = kart.x - p.x;
  const dz = kart.z - p.z;
  return dx * dx + dz * dz < reach * reach && Math.abs(kart.y + 0.6 - p.y) < VERTICAL_REACH;
};

export const updatePickups = (world: RaceWorld, dt: number): void => {
  for (const pickup of world.pickups) {
    if (pickup.cooldown > 0) {
      pickup.cooldown -= dt;
      continue;
    }
    for (const kart of world.karts) {
      if (kart.respawn > 0 || !near(kart, pickup, PICKUP_REACH[pickup.kind])) continue;
      collect(kart, pickup, world);
      break;
    }
  }
};

const collect = (kart: Kart, pickup: Pickup, world: RaceWorld): void => {
  if (pickup.kind === 'box') {
    pickup.cooldown = BOX_RESPAWN;
    world.events.emit({ type: 'itemBox', kart: kart.id });
    startRoulette(kart, world);
    return;
  }
  pickup.cooldown = COIN_RESPAWN;
  kart.coins = Math.min(TUNING.coinMax, kart.coins + 1);
  world.events.emit({ type: 'coin', kart: kart.id });
};

export const updateHazards = (world: RaceWorld): void => {
  for (const hazard of world.hazards) {
    hazard.prevX = hazard.x;
    hazard.prevY = hazard.y;
    hazard.prevZ = hazard.z;
    hazard.lateral = Math.sin((world.time / hazard.period + hazard.phase) * TAU) * hazard.amplitude;
    world.track.main.pointAt(hazard.s, hazard.lateral, hazard);
    for (const kart of world.karts) if (near(kart, hazard, HAZARD_REACH)) hitKart(kart, -1, 'hazard', world);
  }
};
