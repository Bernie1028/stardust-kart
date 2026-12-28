import type { TrackCursor } from '../track/Track';

export type EntityKind = 'disc' | 'seeker' | 'slime' | 'bomb';

/** 場上的道具物件。欄位為所有種類共用，由各行為檔解讀。 */
export interface Entity {
  readonly id: number;
  readonly kind: EntityKind;
  readonly owner: number;
  readonly cursor: TrackCursor;
  x: number; y: number; z: number;
  prevX: number; prevY: number; prevZ: number;
  vx: number; vy: number; vz: number;
  age: number;
  life: number;
  bounces: number;
  grounded: boolean;
  /** 追蹤目標的車輛編號，-1 為沒有。 */
  target: number;
  dead: boolean;
}
