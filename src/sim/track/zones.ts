import type { FlowDef, RangeDef } from '../../data/types';
import type { Ribbon } from './Ribbon';

/** 低重力路段的重力倍率。 */
export const LIGHT_GRAVITY = 0.5;

/** 水流或輸送帶：把貼地的車輛沿路面往前（正）或往後（負）帶。 */
export interface Flow {
  readonly ribbon: Ribbon;
  readonly from: number;
  readonly to: number;
  /** 橫向範圍，占路面半寬的比例。 */
  readonly left: number;
  readonly right: number;
  /** 公尺／秒。 */
  readonly speed: number;
}

export interface SRange {
  readonly from: number;
  readonly to: number;
}

export const rangeOn = (ribbon: Ribbon, { from, to }: RangeDef): SRange => ({ from: ribbon.distanceAt(from), to: ribbon.distanceAt(to) });

export const createFlow = (ribbon: Ribbon, { left = -1, right = 1, speed, ...range }: FlowDef): Flow =>
  ({ ribbon, ...rangeOn(ribbon, range), left, right, speed });

export const flowSpeedAt = (flows: readonly Flow[], ribbon: Ribbon, s: number, lateral: number): number => {
  for (const flow of flows) {
    if (flow.ribbon !== ribbon || s < flow.from || s > flow.to) continue;
    const lane = lateral / ribbon.hw[ribbon.indexAt(s)];
    if (lane >= flow.left && lane <= flow.right) return flow.speed;
  }
  return 0;
};
