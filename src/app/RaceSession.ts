import type { GameAudio, RaceSound } from '../audio/GameAudio';
import { RaceView } from '../render/RaceView';
import type { Stage } from '../render/Stage';
import type { IconSet } from '../render/IconStudio';
import { neutralInput } from '../sim/kart/Kart';
import { RaceWorld, type RaceResult, type RaceSetup } from '../sim/race/RaceWorld';
import { Hud } from '../ui/Hud';
import { promptText } from '../ui/coachText';
import { Coach, type LessonProgress, type RaceStats } from './Coach';
import type { GhostTarget } from './ghostTarget';
import { GhostPlayer } from './Ghost';
import { GhostRecorder } from './GhostRecorder';
import type { Haptics } from './Haptics';
import { InputAssist } from './InputAssist';
import type { InputManager } from './InputManager';
import { recordVersion, type GhostData } from './SaveData';

const INTRO_TIME = 7.8;
const FINISH_CELEBRATION = 3.4;

export type SessionStage = 'intro' | 'racing' | 'celebrating' | 'done';

export interface SessionDeps {
  readonly stage: Stage;
  readonly audio: GameAudio;
  readonly input: InputManager;
  readonly haptics: Haptics;
  readonly icons: IconSet;
  readonly hudHost: HTMLElement;
}

export interface RaceOutcome {
  readonly results: readonly RaceResult[];
  readonly ghost: GhostData | null;
  readonly stats: RaceStats;
}

export interface SessionOptions {
  readonly setup: RaceSetup;
  readonly bestTime?: number;
  readonly ghost: GhostTarget | null;
  readonly lessons: LessonProgress;
  readonly onLesson: (progress: LessonProgress) => void;
  readonly onIntroEnd: () => void;
  readonly onDone: (outcome: RaceOutcome) => void;
}

/** 一場由玩家參與的比賽：把模擬、畫面、聲音與 HUD 接在一起，並控制開場與完賽演出。 */
export class RaceSession {
  readonly world: RaceWorld;
  readonly view: RaceView;
  paused = false;
  stage: SessionStage = 'intro';
  private readonly hud: Hud;
  private readonly sound: RaceSound;
  private readonly coach: Coach;
  private readonly assist: InputAssist;
  private readonly unbindHaptics: () => void;
  private readonly playerInput = neutralInput();
  private readonly recorder: GhostRecorder | null;
  private readonly ghost: GhostPlayer | null;
  private elapsed = 0;

  constructor(private readonly deps: SessionDeps, private readonly options: SessionOptions) {
    this.world = new RaceWorld(options.setup);
    this.view = new RaceView(deps.stage, this.world);
    this.view.cameraRig.setMode('intro');
    this.hud = new Hud(this.world, deps.icons, options.bestTime, options.ghost?.medal ?? null);
    this.hud.root.classList.add('is-hidden');
    deps.hudHost.append(this.hud.root);
    this.sound = deps.audio.createRaceSound(this.world, this.world.player!);
    this.assist = new InputAssist(this.world, this.world.player!);
    this.unbindHaptics = deps.haptics.bind(this.world, this.world.player!.id);
    this.coach = new Coach(this.world, this.world.player!, options.lessons, options.onLesson);
    const timeTrial = options.setup.mode === 'timeTrial';
    this.recorder = timeTrial ? new GhostRecorder(recordVersion(options.setup.track)) : null;
    this.ghost = timeTrial && options.ghost ? new GhostPlayer(this.view.scene, options.ghost.data, options.ghost.pace, this.view.roll) : null;
  }

  skipIntro(): void {
    if (this.stage !== 'intro') return;
    this.stage = 'racing';
    this.deps.input.clearQueued();
    this.view.cameraRig.setMode('chase');
    this.hud.root.classList.remove('is-hidden');
    this.options.onIntroEnd();
  }

  step(dt: number): void {
    if (this.paused) return;
    this.elapsed += dt;
    if (this.stage === 'intro') {
      if (this.elapsed > INTRO_TIME) this.skipIntro();
      return;
    }
    this.deps.input.sample(this.playerInput, this.world.phase !== 'countdown');
    this.assist.apply(this.playerInput, dt);
    if (this.assist.denied) {
      this.sound.deny();
      this.hud.denyItem();
    }
    this.world.step(dt, this.playerInput);
    this.coach.update(dt);
    const player = this.world.player!;
    if (!player.finished) this.recorder?.record(player, this.world.time);
    if (this.world.phase !== 'finished') return;
    if (this.stage === 'racing') {
      this.stage = 'celebrating';
      this.elapsed = 0;
      this.view.cameraRig.setMode('orbit');
      this.hud.root.classList.add('is-finished');
    } else if (this.stage === 'celebrating' && this.elapsed > FINISH_CELEBRATION) {
      this.stage = 'done';
      this.view.cameraRig.aside = true;
      this.hud.root.classList.add('is-hidden');
      this.options.onDone({ results: this.world.results(), ghost: this.recorder?.finish(player) ?? null, stats: this.coach.stats });
    }
  }

  render(alpha: number, dt: number): void {
    const frameDt = this.paused ? 0 : dt;
    this.view.cameraRig.lookBack = this.stage === 'racing' && this.deps.input.lookBack;
    this.ghost?.update(this.world.time);
    this.view.update(this.paused ? 1 : alpha, frameDt);
    if (this.paused) return;
    this.sound.update(frameDt);
    this.hud.update();
    const { prompt } = this.coach;
    this.hud.showPrompt(prompt && promptText(prompt, this.deps.input.mode.source));
  }

  dispose(): void {
    this.unbindHaptics();
    this.coach.dispose();
    this.sound.dispose();
    this.hud.dispose();
    this.ghost?.dispose();
    this.view.dispose();
  }
}
