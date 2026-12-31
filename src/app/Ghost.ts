import type { Scene } from 'three';
import { lerp, lerpAngle } from '../core/math';
import { characterById } from '../data/characters';
import { disposeTree } from '../render/geometry';
import { KartModel } from '../render/kart/KartModel';
import type { RoadRoll } from '../render/track/RoadRoll';
import { SAMPLE_INTERVAL } from './GhostRecorder';
import { GHOST_STRIDE, type GhostData } from './SaveData';

/** 播放半透明的幽靈車；pace 為播放速度。 */
export class GhostPlayer {
  private readonly model: KartModel;

  constructor(private readonly scene: Scene, private readonly data: GhostData, private readonly pace = 1, private readonly roll: RoadRoll | null = null) {
    this.model = new KartModel(characterById(data.character));
    this.model.makeGhost();
    scene.add(this.model.root);
  }

  update(time: number): void {
    const { frames } = this.data;
    const last = frames.length / GHOST_STRIDE - 1;
    const position = (time * this.pace) / SAMPLE_INTERVAL;
    const i = Math.min(Math.floor(position), last - 1);
    // 最後一格早於衝線，沿原方向再延伸一格，才不會在終點線前消失
    this.model.root.visible = i >= 0 && position < last + 1;
    if (!this.model.root.visible) return;
    const t = position - i;
    const at = (frame: number, k: number): number => frames[frame * GHOST_STRIDE + k];
    this.model.root.position.set(lerp(at(i, 0), at(i + 1, 0), t), lerp(at(i, 1), at(i + 1, 1), t), lerp(at(i, 2), at(i + 1, 2), t));
    this.model.root.rotation.set(0, lerpAngle(at(i, 3), at(i + 1, 3), t), 0);
    this.roll?.carry(this.model.root);
  }

  dispose(): void {
    this.scene.remove(this.model.root);
    disposeTree(this.model.root);
  }
}
