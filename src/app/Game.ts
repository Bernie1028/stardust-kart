import { AudioEngine } from '../audio/AudioEngine';
import type { SongId } from '../audio/music/types';
import { SFX, type SfxId } from '../audio/sfx/library';
import { playSound } from '../audio/sfx/synth';
import { FixedLoop } from '../core/FixedLoop';
import { Rng } from '../core/Rng';
import { CHARACTERS, characterById } from '../data/characters';
import { DIFFICULTIES, GP_POINTS } from '../data/difficulty';
import { TRACKS, trackById } from '../data/tracks';
import type { CharacterDef, TrackDef } from '../data/types';
import { createIcons, type IconSet } from '../render/IconStudio';
import { ShowroomView } from '../render/ShowroomView';
import { Stage } from '../render/Stage';
import { GrandPrix } from '../sim/race/GrandPrix';
import type { RaceResult } from '../sim/race/RaceWorld';
import { characterScreen, titleScreen, trackScreen, type ModeId } from '../ui/screens/menus';
import { helpScreen, settingsScreen } from '../ui/screens/options';
import { gpStandingsScreen, introScreen, pauseScreen, resultScreen, timeTrialResultScreen } from '../ui/screens/race';
import { TouchControls } from '../ui/TouchControls';
import { UiManager, type Screen } from '../ui/UiManager';
import { AttractSession } from './AttractSession';
import { InputManager } from './InputManager';
import { detectTouch, InputMode } from './InputMode';
import { enterImmersive, guardPageGestures, releaseOrientation } from './mobile';
import { RaceSession } from './RaceSession';
import { SaveStore, type GhostData, type Settings } from './SaveData';

interface Scene {
  step(dt: number): void;
  render(alpha: number, dt: number): void;
  dispose(): void;
}

export interface GameElements {
  readonly canvas: HTMLCanvasElement;
  readonly ui: HTMLElement;
  readonly hud: HTMLElement;
  readonly curtain: HTMLElement;
}

const CURTAIN_TIME = 260;
/** 觸控的 pointerdown 不算使用者操作，需等手指離開才能啟用音訊。 */
const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;

/** 遊戲流程總控：決定目前的場景與選單，以及它們之間的切換。 */
export class Game {
  private readonly mode = new InputMode(detectTouch(location.search, window.matchMedia('(pointer: coarse)').matches));
  private readonly save = new SaveStore(this.mode.isTouchDevice);
  private readonly input = new InputManager(this.mode);
  private readonly controls: TouchControls;
  private readonly audio: AudioEngine;
  private readonly stage: Stage;
  private readonly ui: UiManager;
  private readonly icons: IconSet;
  private readonly loop: FixedLoop;
  private scene: Scene | null = null;
  private race: RaceSession | null = null;
  private raceMode: ModeId = 'grandPrix';
  private grandPrix: GrandPrix | null = null;
  private attractIndex = 0;
  private transition: Promise<void> | null = null;

  constructor(private readonly elements: GameElements) {
    const { settings } = this.save.state;
    this.audio = new AudioEngine(settings.music, settings.sfx);
    this.input.autoAccelerate = settings.autoAccelerate;
    this.icons = createIcons();
    this.stage = new Stage(elements.canvas, settings.quality);
    this.ui = new UiManager(elements.ui, this.input, { move: () => this.sfx('uiMove'), confirm: () => this.sfx('uiConfirm'), back: () => this.sfx('uiBack') });
    this.loop = new FixedLoop({ step: (dt) => this.step(dt), render: (alpha, dt) => this.render(alpha, dt) });
    this.controls = new TouchControls(this.input.touch, this.icons, () => this.pause());
    this.controls.configure(settings);
    elements.hud.after(this.controls.root);
    this.bindMode();
    for (const type of UNLOCK_EVENTS) window.addEventListener(type, () => !this.race?.paused && this.audio.unlock());
    // UiManager 先訂閱；有選單開啟時動作不會傳到這裡
    this.input.onMenu((action) => {
      const pausing = (action === 'back' || action === 'pause') && this.race?.stage === 'racing' && !this.race.paused;
      if (pausing) this.pause();
      return pausing;
    });
    document.addEventListener('visibilitychange', () => this.onVisibilityChange());
  }

  private bindMode(): void {
    const { mode } = this;
    const apply = (touch: boolean): void => {
      document.documentElement.classList.toggle('is-touch', touch);
      if (!touch) this.ui.focusFirst();
    };
    apply(mode.isTouch);
    mode.onChange(apply);
    guardPageGestures(() => mode.isTouch);
  }

  /** 離開頁面時暫停比賽並靜音；回來後只有非暫停狀態才恢復聲音。 */
  private onVisibilityChange(): void {
    if (document.hidden) {
      if (this.race?.stage === 'racing') this.pause();
      this.audio.setPaused(true);
    } else if (!this.race?.paused) {
      this.audio.setPaused(false);
    }
  }

  start(): void {
    this.loop.start();
    void this.toTitle();
  }

  // ── 主迴圈 ──────────────────────────────────────────────

  private step(dt: number): void {
    this.scene?.step(dt);
    if (this.scene instanceof AttractSession && this.scene.isOver && !this.transition) void this.swapScene(() => this.createAttract());
  }

  private render(alpha: number, dt: number): void {
    this.input.pollMenu(dt);
    const { race } = this;
    const driving = this.mode.isTouch && race?.stage === 'racing' && !race.paused;
    this.controls.update(driving ? race.world.player : null);
    if (!this.scene) return;
    this.scene.render(alpha, dt);
    this.stage.render(dt);
  }

  /** 切換場景。若前一次切換仍在進行會依序執行，不會遺漏玩家的操作。 */
  private async swapScene(create: () => Scene): Promise<void> {
    while (this.transition) await this.transition.catch(() => undefined);
    this.transition = this.runTransition(create);
    try {
      await this.transition;
    } finally {
      this.transition = null;
    }
  }

  /** 以黑幕遮住場景切換，讓建構賽道的停頓不會被看見。 */
  private async runTransition(create: () => Scene): Promise<void> {
    const { curtain } = this.elements;
    try {
      curtain.classList.add('is-closed');
      await new Promise((resolve) => setTimeout(resolve, CURTAIN_TIME));
      this.scene?.dispose();
      this.scene = null;
      this.race = null;
      this.scene = create();
      // 先畫一幀完成著色器編譯，再拉開布幕
      this.scene.render(1, 0);
      this.stage.render(0);
      await new Promise((resolve) => setTimeout(resolve, 60));
    } finally {
      curtain.classList.remove('is-closed');
    }
  }

  private sfx(id: SfxId): void {
    playSound(this.audio, SFX[id]);
  }

  // ── 選單流程 ────────────────────────────────────────────

  private createAttract(): AttractSession {
    return new AttractSession(this.stage, this.attractIndex++, Math.floor(Math.random() * 1e6));
  }

  private async toTitle(): Promise<void> {
    releaseOrientation();
    this.grandPrix = null;
    this.ui.show(null);
    await this.swapScene(() => this.createAttract());
    this.audio.playSong('menu');
    this.showTitle();
  }

  private showTitle(): void {
    const showTitle = (): void => this.showTitle();
    this.ui.show(titleScreen({
      onMode: (mode) => {
        this.raceMode = mode;
        void this.toCharacterSelect();
      },
      onHelp: () => this.ui.show(helpScreen(this.icons, showTitle)),
      onSettings: () => this.showSettings(showTitle),
    }));
  }

  private showSettings(onClose: () => void): void {
    this.ui.show(settingsScreen(this.save.state.settings, (settings) => this.applySettings(settings), onClose));
  }

  private applySettings(settings: Settings): void {
    const qualityChanged = settings.quality !== this.save.state.settings.quality;
    this.save.update({ settings });
    this.audio.setVolumes(settings.music, settings.sfx);
    this.input.autoAccelerate = settings.autoAccelerate;
    this.controls.configure(settings);
    if (qualityChanged) this.stage.setQuality(settings.quality);
  }

  private async toCharacterSelect(): Promise<void> {
    this.ui.show(null);
    this.audio.playSong('menu');
    let showroom: ShowroomView | null = null;
    await this.swapScene(() => {
      const view = new ShowroomView(this.stage);
      view.show(characterById(this.selectedCharacter()));
      showroom = view;
      return { step: () => undefined, render: (_alpha, dt) => view.update(dt), dispose: () => view.dispose() };
    });
    this.showCharacterScreen(showroom);
  }

  private showCharacterScreen(showroom: ShowroomView | null): void {
    this.ui.show(characterScreen({
      icons: this.icons, selected: this.selectedCharacter(), isTouch: () => this.mode.isTouch,
      onPreview: (character) => showroom?.show(character),
      onPick: (character) => {
        this.save.update({ character: character.id });
        this.showTrackScreen(showroom);
      },
      onBack: () => void this.toTitle(),
    }));
  }

  /** 存檔中的角色可能已不存在，找不到時使用第一位。 */
  private selectedCharacter(): string {
    const { character } = this.save.state;
    return CHARACTERS.some((c) => c.id === character) ? character : CHARACTERS[0].id;
  }

  private showTrackScreen(showroom: ShowroomView | null): void {
    this.ui.show(trackScreen({
      mode: this.raceMode, save: this.save.state,
      onDifficulty: (difficulty) => this.save.update({ difficulty }),
      onPick: (track) => {
        if (this.raceMode !== 'grandPrix') {
          void this.startRace(track);
          return;
        }
        this.grandPrix = GrandPrix.start(TRACKS.map((t) => t.id), CHARACTERS, this.selectedCharacter(), GP_POINTS);
        void this.startRace(trackById(this.grandPrix.currentTrack));
      },
      onBack: () => this.showCharacterScreen(showroom),
    }));
  }

  // ── 比賽流程 ────────────────────────────────────────────

  private buildGrid(player: CharacterDef): { grid: CharacterDef[]; playerIndex: number } {
    if (this.raceMode === 'timeTrial') return { grid: [player], playerIndex: 0 };
    const rivals = CHARACTERS.filter((c) => c.id !== player.id);
    // 大獎賽依積分反向起跑，其餘模式由玩家最後起跑
    const order = this.grandPrix && this.grandPrix.raceIndex > 0
      ? [...this.grandPrix.standings].reverse().map((s) => s.character)
      : [...new Rng(Date.now()).shuffled(rivals), player];
    return { grid: order, playerIndex: order.findIndex((c) => c.id === player.id) };
  }

  private async startRace(track: TrackDef): Promise<void> {
    // 由選單點擊同步呼叫，全螢幕需要這個手勢；觸控筆電不強制
    if (this.mode.isTouch && this.mode.isTouchDevice) void enterImmersive();
    try {
      await this.loadRace(track);
    } catch (error) {
      console.error('比賽載入失敗，返回標題', error);
      await this.toTitle();
    }
  }

  private async loadRace(track: TrackDef): Promise<void> {
    const { state } = this.save;
    const { grid, playerIndex } = this.buildGrid(characterById(this.selectedCharacter()));
    const timeTrial = this.raceMode === 'timeTrial';
    const difficulty = DIFFICULTIES.find((d) => d.id === (timeTrial ? 'normal' : state.difficulty))!;
    this.ui.show(null);
    this.audio.playSong(null);
    await this.swapScene(() => {
      const session = new RaceSession(
        { stage: this.stage, audio: this.audio, input: this.input, icons: this.icons, hudHost: this.elements.hud },
        {
          setup: { track, difficulty, grid, playerIndex, mode: timeTrial ? 'timeTrial' : 'race', seed: Math.floor(Math.random() * 1e9) },
          bestTime: state.bestTimes[track.id], ghost: timeTrial ? this.save.loadGhost(track.id) : null,
          onIntroEnd: () => this.ui.show(null),
          onDone: (results, ghost) => this.finishRace(track, results, ghost),
        },
      );
      this.race = session;
      return session;
    });
    const session = this.race;
    this.audio.playSong(track.theme.id as SongId);
    const label = this.grandPrix ? `星塵盃 第 ${this.grandPrix.raceIndex + 1} 戰` : timeTrial ? '計時挑戰' : `單場競速・${difficulty.name}`;
    if (session?.stage === 'intro') this.ui.show(introScreen(track, label, () => session.skipIntro()));
  }

  private pause(): void {
    const { race } = this;
    if (!race || race.paused) return;
    race.paused = true;
    this.audio.setPaused(true);
    const resume = (): void => {
      race.paused = false;
      this.input.clearQueued();
      this.audio.setPaused(false);
      this.ui.show(null);
    };
    const show = (): void => this.ui.show(pauseScreen({
      onResume: resume,
      onRestart: this.grandPrix ? null : () => {
        this.audio.setPaused(false);
        void this.startRace(race.world.setup.track);
      },
      onSettings: () => this.showSettings(show),
      onQuit: () => {
        this.audio.setPaused(false);
        void this.toTitle();
      },
    }));
    show();
  }

  private finishRace(track: TrackDef, results: readonly RaceResult[], ghost: GhostData | null): void {
    this.audio.playSong('results');
    if (this.raceMode === 'timeTrial') {
      this.finishTimeTrial(track, results[0], ghost);
      return;
    }
    if (this.grandPrix) {
      const next = this.grandPrix.record(results);
      this.grandPrix = next;
      this.show(resultScreen({ icons: this.icons, results, actions: [{ label: '查看總積分', run: () => this.showGpStandings(next) }] }));
      return;
    }
    this.show(resultScreen({ icons: this.icons, results, actions: this.replayActions(track) }));
  }

  private finishTimeTrial(track: TrackDef, result: RaceResult, ghost: GhostData | null): void {
    const { bestTimes } = this.save.state;
    const previous = bestTimes[track.id];
    this.show(timeTrialResultScreen(result, previous, this.replayActions(track)));
    if (previous !== undefined && previous <= result.time) return;
    this.save.update({ bestTimes: { ...bestTimes, [track.id]: result.time } });
    if (ghost) this.save.saveGhost(track.id, ghost);
  }

  private replayActions(track: TrackDef): { label: string; run: () => void }[] {
    return [
      { label: '再玩一次', run: () => void this.startRace(track) },
      { label: '換賽道', run: () => void this.toCharacterSelect() },
      { label: '主選單', run: () => void this.toTitle() },
    ];
  }

  private showGpStandings(gp: GrandPrix): void {
    if (gp.isOver) {
      const { trophies, difficulty } = this.save.state;
      const best = Math.min(trophies[difficulty] ?? Infinity, gp.playerRank);
      this.save.update({ trophies: { ...trophies, [difficulty]: best } });
    }
    this.show(gpStandingsScreen(this.icons, gp, () => void (gp.isOver ? this.toTitle() : this.startRace(trackById(gp.currentTrack)))));
  }

  private show(screen: Screen): void {
    this.ui.show(screen);
  }
}
