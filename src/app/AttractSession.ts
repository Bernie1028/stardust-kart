import { CHARACTERS } from '../data/characters';
import { DIFFICULTIES } from '../data/difficulty';
import { TRACKS } from '../data/tracks';
import { RaceView } from '../render/RaceView';
import type { Stage } from '../render/Stage';
import { neutralInput } from '../sim/kart/Kart';
import { RaceWorld } from '../sim/race/RaceWorld';

const FOCUS_INTERVAL = 9;

/** 標題畫面背後的全 AI 展示賽。 */
export class AttractSession {
  private readonly world: RaceWorld;
  private readonly view: RaceView;
  private readonly input = neutralInput();
  private sinceSwitch = 0;

  constructor(stage: Stage, trackIndex: number, seed: number) {
    this.world = new RaceWorld({
      track: TRACKS[trackIndex % TRACKS.length], difficulty: DIFFICULTIES[2], grid: CHARACTERS, playerIndex: -1, mode: 'race', seed,
    });
    this.view = new RaceView(stage, this.world);
    this.view.cameraRig.setMode('tv');
  }

  get isOver(): boolean {
    return this.world.phase === 'finished';
  }

  step(dt: number): void {
    this.world.step(dt, this.input);
    this.sinceSwitch += dt;
    if (this.sinceSwitch < FOCUS_INTERVAL) return;
    this.sinceSwitch = 0;
    this.view.focus = this.world.standings[Math.floor(Math.random() * 4)].id;
  }

  render(alpha: number, dt: number): void {
    this.view.update(alpha, dt);
  }

  dispose(): void {
    this.view.dispose();
  }
}
