import type { Kart } from '../sim/kart/Kart';
import type { RaceWorld } from '../sim/race/RaceWorld';
import type { AudioEngine } from './AudioEngine';
import { tonicOffset } from './cues';
import type { SongId } from './music/types';
import { RaceAudio } from './RaceAudio';
import { SFX, type SfxId } from './sfx/library';
import { playSound, type PlayOptions } from './sfx/synth';

/** 排定配樂與檢查播放狀態的間隔（毫秒）。 */
const AUDIO_TICK = 60;

/** 一場比賽的聲音。 */
export interface RaceSound {
  update(dt: number): void;
  /** 按了道具鍵但手上沒有道具。 */
  deny(): void;
  dispose(): void;
}

/**
 * 遊戲使用聲音的唯一入口。聲音可有可無：瀏覽器無法建立音訊時改為無聲，
 * 播放途中故障則略過那個聲音，都不會中斷遊戲。
 */
export class GameAudio {
  private readonly engine: AudioEngine | null;
  private hasWarned = false;

  constructor(create: () => AudioEngine) {
    let engine: AudioEngine | null = null;
    try {
      engine = create();
    } catch (error) {
      this.warn(error);
    }
    this.engine = engine;
    if (!engine) return;
    setInterval(() => {
      this.attempt((e) => e.keepPlaying());
      this.attempt((e) => e.scheduleMusic());
    }, AUDIO_TICK);
  }

  /** 瀏覽器規定需由使用者操作觸發；重複呼叫無害。 */
  unlock(): void {
    this.attempt((engine) => engine.unlock());
  }

  setVolumes(music: number, sfx: number): void {
    this.attempt((engine) => engine.setVolumes(music, sfx));
  }

  setSuspended(suspended: boolean): void {
    this.attempt((engine) => engine.setSuspended(suspended));
  }

  setRacePaused(paused: boolean): void {
    this.attempt((engine) => engine.setRacePaused(paused));
  }

  playSong(id: SongId | null): void {
    this.attempt((engine) => engine.playSong(id));
  }

  play(id: SfxId, options?: PlayOptions): void {
    this.attempt((engine) => playSound(engine, SFX[id], options));
  }

  /** 結算曲播放時的號角：壓低配樂並移到相同調性。 */
  fanfare(id: SfxId): void {
    this.attempt((engine) => engine.duck(0.6, 1.6));
    this.play(id, { semitones: tonicOffset('results') });
  }

  createRaceSound(world: RaceWorld, listener: Kart): RaceSound {
    let sound: RaceAudio | null = null;
    this.attempt((engine) => {
      sound = new RaceAudio(engine, world, listener, (action) => this.attempt(action));
    });
    const use = (action: (sound: RaceAudio) => void): void => this.attempt(() => sound && action(sound));
    return { update: (dt) => use((s) => s.update(dt)), deny: () => use((s) => s.deny()), dispose: () => use((s) => s.dispose()) };
  }

  private attempt(action: (engine: AudioEngine) => void): void {
    if (!this.engine) return;
    try {
      action(this.engine);
    } catch (error) {
      this.warn(error);
    }
  }

  /** 同一個故障可能每幀重複，只記錄第一次。 */
  private warn(error: unknown): void {
    if (this.hasWarned) return;
    this.hasWarned = true;
    console.warn('音訊無法正常運作，遊戲會繼續進行', error);
  }
}
