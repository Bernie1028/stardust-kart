import type { Rng } from '../../core/Rng';
import { ITEMS, ITEM_IDS } from '../../data/items';
import type { ItemId } from '../../data/types';
import type { Kart, KartInput } from '../kart/Kart';
import type { RaceWorld } from '../race/RaceWorld';
import type { Entity } from './entities';
import { ENTITY_BEHAVIORS, ITEM_BEHAVIORS } from './registry';

export const MAX_SLOTS = 2;
export const ROULETTE_TIME = 1.7;
/** 投射物剛丟出時不會打到自己。 */
const OWNER_GRACE = 0.6;
const VERTICAL_REACH = 2.2;
const KART_HIT_RADIUS = 1.1;

export const rollItem = (rank: number, fieldSize: number, rng: Rng): ItemId => {
  // 車輛較少時把名次等比放大到 8 人權重表
  const row = fieldSize <= 1 ? 0 : Math.round(((rank - 1) / (fieldSize - 1)) * 7);
  return rng.weighted(ITEM_IDS.map((id) => [id, ITEMS[id].weights[row]] as const));
};

export const startRoulette = (kart: Kart, world: RaceWorld): void => {
  if (kart.rouletteItem || kart.items.length >= MAX_SLOTS) return;
  kart.rouletteItem = rollItem(kart.rank, world.karts.length, world.rng);
  kart.rouletteTime = ROULETTE_TIME;
};

export const updateKartItems = (kart: Kart, input: KartInput, world: RaceWorld, dt: number): void => {
  if (kart.rouletteItem) {
    kart.rouletteTime -= dt;
    if (kart.rouletteTime <= 0) {
      const id = kart.rouletteItem;
      kart.items.push({ id, uses: ITEMS[id].uses });
      kart.rouletteItem = null;
      world.events.emit({ type: 'itemReady', kart: kart.id, item: id });
    }
  }
  if (!input.useItem || kart.stunned || kart.falling || kart.comet > 0 || kart.items.length === 0) return;
  const slot = kart.items[0];
  slot.uses--;
  if (slot.uses <= 0) kart.items.shift();
  world.events.emit({ type: 'itemUse', kart: kart.id, item: slot.id });
  ITEM_BEHAVIORS[slot.id].use(kart, world, input.aimBack);
};

export const updateEntities = (world: RaceWorld, dt: number): void => {
  for (const entity of world.entities) {
    if (entity.dead) continue;
    entity.prevX = entity.x;
    entity.prevY = entity.y;
    entity.prevZ = entity.z;
    ENTITY_BEHAVIORS[entity.kind].update(entity, world, dt);
    entity.age += dt;
    if (entity.age > entity.life) entity.dead = true;
    if (!entity.dead) touchKarts(entity, world);
  }
  world.removeDeadEntities();
};

const touchKarts = (entity: Entity, world: RaceWorld): void => {
  const behavior = ENTITY_BEHAVIORS[entity.kind];
  const reach = behavior.radius + KART_HIT_RADIUS;
  for (const kart of world.karts) {
    if (kart.respawn > 0 || (kart.id === entity.owner && entity.age < OWNER_GRACE)) continue;
    const dx = kart.x - entity.x;
    const dz = kart.z - entity.z;
    if (dx * dx + dz * dz > reach * reach || Math.abs(kart.y - entity.y) > VERTICAL_REACH) continue;
    behavior.onTouch(entity, kart, world);
    if (entity.dead) return;
  }
};
