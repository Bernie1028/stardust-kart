import { AudioEngine } from '../audio/AudioEngine';
import { GameAudio } from '../audio/GameAudio';
import { THEME_SONG } from '../audio/themeSong';
import { FixedLoop } from '../core/FixedLoop';
import { Rng } from '../core/Rng';
import { CHARACTERS, characterById } from '../data/characters';
import { DIFFICULTIES } from '../data/difficulty';
import { GRAND_PRIX, trackById } from '../data/tracks';
import type { CharacterDef, DifficultyId, GrandPrixDef, TrackDef } from '../data/types';
import { createIcons, type IconSet } from '../render/IconStudio';
import { PodiumView } from '../render/PodiumView';
import { ShowroomView } from '../render/ShowroomView';
import { Stage } from '../render/Stage';
import { GrandPrix } from '../sim/race/GrandPrix';
import type { RaceResult } from '../sim/race/RaceWorld';
import { medalRow } from '../ui/medals';
import { characterScreen, titleScreen, type ModeId } from '../ui/screens/menus';
import { helpScreen, settingsScreen } from '../ui/screens/options';
import { gpStandingsScreen, introScreen, pauseScreen, podiumScreen, resultScreen, timeTrialResultScreen } from '../ui/screens/race';
import { trackScreen } from '../ui/screens/trackSelect';
import { TouchControls } from '../ui/TouchControls';
import { UiManager, type Screen } from '../ui/UiManager';
import { adviceFor, easierDifficulty } from './advice';
import { AttractSession } from './AttractSession';
import { cupFor, gpOutcome, isMirrorUnlocked, type GpOutcome } from './goals';
import { ghostTarget } from './ghostTarget';
import { grandPrixOf, restoreGrandPrix, rulesOf } from './gpRules';
import { Haptics, SAMPLE_RUMBLE } from './Haptics';
import { InputManager } from './InputManager';
import { detectTouch, InputMode } from './InputMode';
import { enterImmersive, guardPageGestures, releaseOrientation } from './mobile';
import type { GhostChoice } from './medals';
import { RaceSession, type RaceOutcome } from './RaceSession';
import { bestTimeOn, recordVersion, SaveStore, type GhostData, type Settings } from './SaveData';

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
  private readonly save = new SaveStore({ touchDevice: this.mode.isTouchDevice, calm: window.matchMedia('(prefers-reduced-motion: reduce)').matches });
  private readonly input = new InputManager(this.mode);
  private readonly haptics = new Haptics(this.mode, () => this.input.gamepad);
  private readonly controls: TouchControls;
  private readonly audio: GameAudio;
  private readonly stage: Stage;
  private readonly ui: UiManager;
  private readonly icons: IconSet;
  private readonly loop: FixedLoop;
  private scene: Scene | null = null;
  private race: RaceSession | null = null;
  private raceMode: ModeId = 'grandPrix';
  private grandPrix: GrandPrix | null = null;
  private ghostChoice: GhostChoice = 'own';
  private mirror = false;
  /** 選單目前列出的盃賽。 */
  private cup = GRAND_PRIX[0];
  private attractIndex = 0;
  private transition: Promise<void> | null = null;
  private failed = false;

  /** onFatal 在遊戲無法繼續時呼叫一次，由外層顯示訊息。 */
  constructor(private readonly elements: GameElements, private readonly onFatal: () => void) {
    const { settings } = this.save.state;
    this.audio = new GameAudio(() => new AudioEngine(settings.music, settings.sfx, this.mode.isTouchDevice ? 'balanced' : 'interactive'));
    this.input.autoAccelerate = settings.autoAccelerate;
    this.haptics.enabled = settings.haptics;
    this.icons = createIcons();
    this.stage = new Stage(elements.canvas, settings.quality);
    this.ui = new UiManager(elements.ui, this.input, { move: () => this.audio.play('uiMove'), confirm: () => this.audio.play('uiConfirm'), back: () => this.audio.play('uiBack') });
    this.loop = new FixedLoop({ step: (dt) => this.step(dt), render: (alpha, dt) => this.render(alpha, dt), onError: (error) => this.fail(error) });
    this.controls = new TouchControls(this.input.touch, this.icons, () => this.pause());
    this.controls.configure(settings);
    elements.hud.after(this.controls.root);
    this.bindMode();
    for (const type of UNLOCK_EVENTS) window.addEventListener(type, () => !this.failed && this.audio.unlock());
    // UiManager 先訂閱；有選單開啟時動作不會傳到這裡
    this.input.onMenu((action) => {
      if (this.failed) return true;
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

  /** 離開頁面時暫停比賽並靜音；比賽要由玩家自己恢復。 */
  private onVisibilityChange(): void {
    if (this.failed) return;
    if (document.hidden) {
      if (this.race?.stage === 'racing') this.pause();
      this.audio.setSuspended(true);
    } else {
      this.audio.setSuspended(false);
    }
  }

  start(): void {
    this.loop.start();
    this.run(this.toTitle());
  }

  /** 無法復原的錯誤：停止一切並告知玩家，不要留下凍結的畫面。 */
  private fail(error: unknown): void {
    console.error('遊戲發生無法復原的錯誤', error);
    if (this.failed) return;
    this.failed = true;
    this.loop.stop();
    this.audio.setSuspended(true);
    this.haptics.stop();
    this.ui.show(null);
    this.onFatal();
  }

  /** 執行不需等待的流程，並確保失敗時玩家看得到訊息。 */
  private run(task: Promise<void>): void {
    task.catch((error: unknown) => this.fail(error));
  }

  // ── 主迴圈 ──────────────────────────────────────────────

  private step(dt: number): void {
    this.scene?.step(dt);
    if (this.scene instanceof AttractSession && this.scene.isOver && !this.transition) this.run(this.swapScene(() => this.createAttract()));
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
    const { state } = this.save;
    const resumable = this.savedGrandPrix();
    this.ui.show(titleScreen({
      save: state, resumable,
      onResume: () => resumable && this.continueGrandPrix(resumable),
      onMode: (mode) => {
        this.raceMode = mode;
        this.run(this.toCharacterSelect());
      },
      onHelp: () => this.ui.show(helpScreen(this.icons, showTitle)),
      onSettings: () => this.showSettings(showTitle),
    }));
  }

  private showSettings(onClose: () => void): void {
    this.ui.show(settingsScreen(this.save.state.settings, (settings) => this.applySettings(settings), onClose, this.haptics.isAvailable));
  }

  private applySettings(settings: Settings): void {
    const previous = this.save.state.settings;
    this.save.update({ settings });
    this.audio.setVolumes(settings.music, settings.sfx);
    this.input.autoAccelerate = settings.autoAccelerate;
    this.controls.configure(settings);
    this.haptics.enabled = settings.haptics;
    // 讓玩家立刻聽到、感受到新的設定
    if (settings.sfx !== previous.sfx) this.audio.play('coin');
    if (settings.haptics && !previous.haptics) this.haptics.play(SAMPLE_RUMBLE);
    if (settings.quality !== previous.quality) this.stage.setQuality(settings.quality);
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
      onBack: () => this.run(this.toTitle()),
    }));
  }

  /** 存檔中的角色可能已不存在，找不到時使用第一位。 */
  private selectedCharacter(): string {
    const { character } = this.save.state;
    return CHARACTERS.some((c) => c.id === character) ? character : CHARACTERS[0].id;
  }

  private showTrackScreen(showroom: ShowroomView | null): void {
    this.ui.show(trackScreen({
      icons: this.icons, hasProgress: this.savedGrandPrix() !== null, mode: this.raceMode, save: this.save.state, bestTime: (track) => bestTimeOn(this.save.state, track),
      onDifficulty: (difficulty) => this.save.update({ difficulty }),
      mirror: isMirrorUnlocked(this.save.state) ? this.mirror : null, onMirror: (on) => { this.mirror = on; },
      cup: this.cup, onCup: (cup) => { this.cup = cup; },
      ghost: this.ghostChoice, onGhost: (choice) => { this.ghostChoice = choice; },
      onPick: (track) => this.run(this.startRace(track)),
      onStartGrandPrix: () => this.startGrandPrix(this.cup, this.selectedCharacter(), this.save.state.difficulty),
      onBack: () => this.showCharacterScreen(showroom),
    }));
  }

  // ── 大獎賽 ──────────────────────────────────────────────

  /** 存檔中可接續的大獎賽；賽程改版後無法接續則為 null。 */
  private savedGrandPrix(): GrandPrix | null {
    const { grandPrix } = this.save.state;
    return grandPrix && restoreGrandPrix(grandPrix);
  }

  private startGrandPrix(cup: GrandPrixDef, playerId: string, difficulty: DifficultyId): void {
    this.continueGrandPrix(GrandPrix.start({ ...rulesOf(cup), playerId, difficulty }));
  }

  /** 進行目前這一戰；難度與車手以這次大獎賽開始時為準。 */
  private continueGrandPrix(gp: GrandPrix): void {
    this.raceMode = 'grandPrix';
    this.grandPrix = gp;
    this.cup = grandPrixOf(gp);
    this.run(this.startRace(trackById(gp.currentTrack), gp.difficulty));
  }

  /** 比賽一結束就存檔，此後關閉網頁也不會遺失。 */
  private finishGpRace(gp: GrandPrix, results: readonly RaceResult[], note: string | null): void {
    const outcome = gp.isOver ? gpOutcome(this.save.state, gp) : null;
    this.grandPrix = gp;
    this.save.update(outcome ? outcome.patch : { grandPrix: gp.snapshot() });
    const actions = outcome
      ? [{ label: '前往頒獎典禮', run: () => this.run(this.toPodium(gp, outcome)) }]
      : [{ label: '下一場', run: () => this.continueGrandPrix(gp) }, { label: '先休息，之後繼續', run: () => this.run(this.toTitle()) }];
    const showStandings = (): void => this.show(gpStandingsScreen(this.icons, gp, grandPrixOf(gp).name, actions));
    this.show(resultScreen({ icons: this.icons, results, note, actions: [{ label: '查看總積分', run: showStandings }] }));
  }

  private async toPodium(gp: GrandPrix, outcome: GpOutcome): Promise<void> {
    const { difficulty, player, standings } = gp;
    const cup = grandPrixOf(gp);
    this.ui.show(null);
    await this.swapScene(() => {
      const view = new PodiumView(this.stage, { ranking: standings.map((s) => s.character), player: outcome.rank - 1, cup: cupFor(outcome.rank) });
      return { step: () => undefined, render: (_alpha, dt) => view.update(dt), dispose: () => view.dispose() };
    });
    const { challenge } = outcome;
    const again = { label: '再挑戰一次', run: () => this.startGrandPrix(cup, player.id, difficulty) };
    const harder = challenge ? [{ label: `挑戰「${challenge.name}」`, run: () => this.startGrandPrix(cup, player.id, challenge.id) }] : [];
    const { name } = DIFFICULTIES.find((d) => d.id === difficulty)!;
    if (cupFor(outcome.rank)) this.audio.fanfare('trophy');
    this.show(podiumScreen(this.icons, outcome, { cup: cup.name, difficulty: name }, [...harder, again, { label: '主選單', run: () => this.run(this.toTitle()) }]));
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

  /** difficultyId 可只為這一場改變難度，不影響玩家儲存的選擇。 */
  private async startRace(track: TrackDef, difficultyId = this.save.state.difficulty): Promise<void> {
    // 由選單點擊同步呼叫，全螢幕需要這個手勢；觸控筆電不強制
    if (this.mode.isTouch && this.mode.isTouchDevice) void enterImmersive();
    try {
      await this.loadRace(track, difficultyId);
    } catch (error) {
      console.error('比賽載入失敗，返回標題', error);
      await this.toTitle();
    }
  }

  private async loadRace(track: TrackDef, difficultyId: DifficultyId): Promise<void> {
    const { state } = this.save;
    const { grid, playerIndex } = this.buildGrid(this.grandPrix?.player ?? characterById(this.selectedCharacter()));
    const timeTrial = this.raceMode === 'timeTrial';
    const difficulty = DIFFICULTIES.find((d) => d.id === (timeTrial ? 'normal' : difficultyId))!;
    this.ui.show(null);
    this.audio.playSong(null);
    await this.swapScene(() => {
      const session = new RaceSession(
        { stage: this.stage, audio: this.audio, input: this.input, haptics: this.haptics, icons: this.icons, hudHost: this.elements.hud },
        {
          setup: { track, difficulty, grid, playerIndex, mode: timeTrial ? 'timeTrial' : 'race', seed: Math.floor(Math.random() * 1e9) },
          bestTime: bestTimeOn(state, track), ghost: timeTrial ? ghostTarget(track, { choice: this.ghostChoice, own: this.save.loadGhost(track), bestTime: bestTimeOn(state, track) }) : null,
          onIntroEnd: () => this.ui.show(null),
          lessons: state.lessons, onLesson: (lessons) => this.save.update({ lessons }),
          onDone: (outcome) => this.finishRace(track, difficulty.id, outcome),
        },
      );
      this.race = session;
      return session;
    });
    const session = this.race;
    this.audio.playSong(THEME_SONG[track.theme.id]);
    const label = this.grandPrix ? `${grandPrixOf(this.grandPrix).name} 第 ${this.grandPrix.raceIndex + 1} 戰` : timeTrial ? '計時挑戰' : `單場競速・${difficulty.name}`;
    if (session?.stage === 'intro') this.ui.show(introScreen(track, label, () => session.skipIntro(), timeTrial ? medalRow(track.id, bestTimeOn(state, track)) : null));
  }

  private pause(): void {
    const { race } = this;
    if (!race || race.paused) return;
    race.paused = true;
    this.haptics.stop();
    this.audio.setRacePaused(true);
    const resume = (): void => {
      race.paused = false;
      this.input.clearQueued();
      this.audio.setRacePaused(false);
      this.ui.show(null);
    };
    const { grandPrix } = this;
    const note = grandPrix && (grandPrix.raceIndex > 0 ? '離開後可從主選單繼續，這一戰會重新開始' : '第一戰跑完後才會保存進度');
    const show = (): void => this.ui.show(pauseScreen({
      note,
      onResume: resume,
      onRestart: this.grandPrix ? null : () => {
        this.audio.setRacePaused(false);
        this.run(this.startRace(race.world.setup.track, race.world.setup.difficulty.id));
      },
      onSettings: () => this.showSettings(show),
      onQuit: () => {
        this.audio.setRacePaused(false);
        this.run(this.toTitle());
      },
    }));
    show();
  }

  private finishRace(track: TrackDef, difficulty: DifficultyId, { results, ghost, stats }: RaceOutcome): void {
    this.audio.playSong('results');
    if (this.raceMode === 'timeTrial') {
      this.finishTimeTrial(track, results[0], ghost);
      return;
    }
    const rank = results.find((r) => r.isPlayer)?.rank ?? results.length;
    const note = adviceFor(rank, stats);
    if (this.grandPrix) {
      this.finishGpRace(this.grandPrix.record(results), results, note);
      return;
    }
    const [again, ...others] = this.replayActions(track, difficulty);
    const easier = easierDifficulty(rank, difficulty);
    const retry = easier ? [{ label: `改用「${easier.name}」再試`, run: () => this.run(this.startRace(track, easier.id)) }] : [];
    this.show(resultScreen({ icons: this.icons, results, note, actions: [again, ...retry, ...others] }));
  }

  private finishTimeTrial(track: TrackDef, result: RaceResult, ghost: GhostData | null): void {
    const { bestTimes } = this.save.state;
    const previous = bestTimeOn(this.save.state, track);
    this.show(timeTrialResultScreen(track.id, result, previous, this.replayActions(track, 'normal')));
    if (previous !== undefined && previous <= result.time) return;
    this.audio.fanfare('newRecord');
    this.save.update({ bestTimes: { ...bestTimes, [track.id]: { time: result.time, version: recordVersion(track) } } });
    if (ghost) this.save.saveGhost(track.id, ghost);
  }

  private replayActions(track: TrackDef, difficulty: DifficultyId): { label: string; run: () => void }[] {
    return [
      { label: '再玩一次', run: () => this.run(this.startRace(track, difficulty)) },
      { label: '換賽道', run: () => this.run(this.toCharacterSelect()) },
      { label: '主選單', run: () => this.run(this.toTitle()) },
    ];
  }

  private show(screen: Screen): void {
    this.ui.show(screen);
  }
}
