import type { Kart } from '../sim/kart/Kart';
import { GHOST_STRIDE, type GhostData } from './SaveData';

/** 幽靈車影格的間隔秒數。 */
export const SAMPLE_INTERVAL = 0.1;
const round = (v: number): number => Math.round(v * 100) / 100;

/** 計時賽錄製車輛軌跡。 */
export class GhostRecorder {
  private readonly frames: number[] = [];

  constructor(private readonly version: string) {}

  record(kart: Kart, time: number): void {
    if (time < (this.frames.length / GHOST_STRIDE) * SAMPLE_INTERVAL) return;
    this.frames.push(round(kart.x), round(kart.y), round(kart.z), round(kart.yaw));
  }

  finish(kart: Kart): GhostData {
    return { character: kart.character.id, time: kart.finishTime, version: this.version, frames: this.frames };
  }
}
