import type { ItemId } from '../../data/types';
import type { Kart } from '../kart/Kart';
import type { RaceWorld } from '../race/RaceWorld';
import type { Entity, EntityKind } from './entities';

/** 道具行為：使用時做什麼，以及 AI 何時該用。新增道具時實作它並註冊到 registry.ts。 */
export interface ItemBehavior {
  use(kart: Kart, world: RaceWorld, aimBack: boolean): void;
  /** AI 每次思考時呼叫；回傳是否使用與方向。 */
  aiDecision(kart: Kart, world: RaceWorld): 'hold' | 'use' | 'useBack';
}

/** 場上物件行為。 */
export interface EntityBehavior {
  readonly radius: number;
  update(entity: Entity, world: RaceWorld, dt: number): void;
  onTouch(entity: Entity, kart: Kart, world: RaceWorld): void;
}

export type ItemRegistry = Readonly<Record<ItemId, ItemBehavior>>;
export type EntityRegistry = Readonly<Record<EntityKind, EntityBehavior>>;
