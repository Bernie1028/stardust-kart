import type { EventBus } from '../../core/EventBus';
import type { SimEvent } from '../events';
import type { Track } from '../track/Track';

/** 車輛系統需要的外部環境。 */
export interface KartContext {
  readonly track: Track;
  readonly events: EventBus<SimEvent>;
  readonly speedScale: number;
}
