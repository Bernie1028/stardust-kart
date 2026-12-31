import type { ItemId } from '../data/types';
import type { AnimalKind } from './race/animals';

export type BoostKind = 'drift' | 'pad' | 'item' | 'start' | 'trick' | 'draft';
export type HitCause = 'disc' | 'seeker' | 'slime' | 'bomb' | 'emp' | 'rush' | 'hazard' | 'cow' | 'groundhog';

/** 模擬層對外的唯一輸出管道：渲染、音訊、UI 都只訂閱這些事件。 */
export type SimEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'lap'; kart: number; lap: number; time: number }
  | { type: 'finish'; kart: number; rank: number; time: number }
  | { type: 'hop'; kart: number }
  | { type: 'land'; kart: number; impact: number }
  | { type: 'trick'; kart: number }
  | { type: 'driftTier'; kart: number; tier: number }
  | { type: 'boost'; kart: number; kind: BoostKind; power: number }
  | { type: 'stall'; kart: number }
  | { type: 'wallHit'; kart: number; intensity: number }
  | { type: 'bump'; a: number; b: number; intensity: number }
  | { type: 'hit'; kart: number; by: number; cause: HitCause }
  | { type: 'shieldBreak'; kart: number }
  | { type: 'itemBox'; kart: number }
  | { type: 'itemReady'; kart: number; item: ItemId }
  | { type: 'itemUse'; kart: number; item: ItemId }
  | { type: 'coin'; kart: number }
  | { type: 'explosion'; x: number; y: number; z: number; radius: number }
  | { type: 'animalHit'; kind: AnimalKind; x: number; y: number; z: number }
  | { type: 'bounce'; x: number; y: number; z: number }
  | { type: 'emp'; kart: number }
  | { type: 'fall'; kart: number }
  | { type: 'respawn'; kart: number };
