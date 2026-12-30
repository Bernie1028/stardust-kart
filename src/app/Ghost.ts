import type { Scene } from 'three';
import { lerp, lerpAngle } from '../core/math';
import { characterById } from '../data/characters';
import { disposeTree } from '../render/geometry';
import { KartModel } from '../render/kart/KartModel';
import type { Kart } from '../sim/kart/Kart';
import { GHOST_STRIDE, type GhostData } from './SaveData';

const SAMPLE_INTERVAL = 0.1;
const round = (v: number): number => Math.round(v * 100) / 100;

/** 計時賽錄製玩家軌跡。 */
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

/** 播放最佳紀錄的半透明幽靈車。 */
export class GhostPlayer {
  private readonly model: KartModel;

  constructor(private readonly scene: Scene, private readonly data: GhostData) {
    this.model = new KartModel(characterById(data.character));
    this.model.makeGhost();
    scene.add(this.model.root);
  }

  update(time: number): void {
    const { frames } = this.data;
    const last = frames.length / GHOST_STRIDE - 1;
    const position = time / SAMPLE_INTERVAL;
    const i = Math.min(Math.floor(position), last - 1);
    this.model.root.visible = i >= 0 && position < last;
    if (!this.model.root.visible) return;
    const t = position - i;
    const at = (frame: number, k: number): number => frames[frame * GHOST_STRIDE + k];
    this.model.root.position.set(lerp(at(i, 0), at(i + 1, 0), t), lerp(at(i, 1), at(i + 1, 1), t), lerp(at(i, 2), at(i + 1, 2), t));
    this.model.root.rotation.y = lerpAngle(at(i, 3), at(i + 1, 3), t);
  }

  dispose(): void {
    this.scene.remove(this.model.root);
    disposeTree(this.model.root);
  }
}
