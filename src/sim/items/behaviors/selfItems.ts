import { applyBoost, cancelDrift, hitKart } from '../../kart/status';
import { TUNING as T } from '../../kart/tuning';
import type { ItemBehavior } from '../types';

/** 直線且沒在加速時才使用，避免浪費。 */
const wantsSpeed: ItemBehavior['aiDecision'] = (kart, world) => {
  const { ribbon, index } = kart.cursor;
  const ahead = ribbon.wrapIndex(index + 10);
  const straight = Math.abs(ribbon.curvature[index]) < 0.015 && Math.abs(ribbon.curvature[ahead]) < 0.015;
  const offroad = world.track.surfaceAt(kart.cursor) === 'offroad';
  return kart.boostTime <= 0 && (straight || offroad) ? 'use' : 'hold';
};

export const turbo: ItemBehavior = {
  use: (kart, world) => applyBoost(kart, 'item', T.itemBoost, world, 1.04),
  aiDecision: wantsSpeed,
};

export const shield: ItemBehavior = {
  use: (kart) => {
    kart.shield = T.shieldTime;
  },
  aiDecision: (kart, world) => (kart.shield <= 0 && (world.isThreatened(kart) || world.rng.chance(0.02)) ? 'use' : 'hold'),
};

export const prism: ItemBehavior = {
  use: (kart) => {
    kart.prism = T.prismTime;
    kart.shrink = 0;
  },
  aiDecision: () => 'use',
};

const COMET_BASE_TIME = 3;
const COMET_TIME_PER_RANK = 0.42;

export const comet: ItemBehavior = {
  use: (kart, world) => {
    cancelDrift(kart);
    kart.shrink = 0;
    kart.comet = COMET_BASE_TIME + kart.rank * COMET_TIME_PER_RANK;
    applyBoost(kart, 'item', 0.5, world, 1.1);
  },
  aiDecision: () => 'use',
};

const EMP_SHRINK_BASE = 2.5;

export const emp: ItemBehavior = {
  use: (kart, world) => {
    world.events.emit({ type: 'emp', kart: kart.id });
    for (const other of world.karts) {
      if (other === kart || other.finished || other.progress <= kart.progress) continue;
      // 越前面的對手縮小越久
      const duration = EMP_SHRINK_BASE + (world.karts.length - other.rank) * 0.45;
      if (hitKart(other, kart.id, 'emp', world)) other.shrink = duration;
    }
  },
  aiDecision: (kart, world) => (kart.rank > 4 && world.rng.chance(0.05) ? 'use' : 'hold'),
};
