import { clamp } from '../core/math';
import type { ItemId } from '../data/types';
import type { SimEvent } from '../sim/events';
import type { Kart } from '../sim/kart/Kart';
import { TUNING } from '../sim/kart/tuning';
import { onImpact } from '../sim/impacts';
import type { RaceWorld } from '../sim/race/RaceWorld';
import { driftTierOf } from '../sim/kart/drift';
import type { AudioEngine } from './AudioEngine';
import { finishSound, tonicOffset } from './cues';
import { EngineVoice, NoiseLoop } from './sfx/EngineVoice';
import { SFX, type SfxId } from './sfx/library';
import { playSound } from './sfx/synth';
import { StatusCues } from './StatusCues';
import { THEME_SONG } from './themeSong';

const HEARING_RANGE = 65;
const OPPONENT_VOICES = 3;
const FINAL_LAP_TEMPO = 1.12;
/** 縮小時引擎聲變尖。 */
const SHRUNK_PITCH = 1.35;
/** 一次打中多人時，確認音只播一次。 */
const CONFIRM_GAP = 0.2;
/** 完賽短樂句播完後才接結算曲。 */
const RESULTS_DELAY = 1.9;
const DRIFT_SOUND = ['drift1', 'drift2', 'drift3'] as const;
const ITEM_SOUND: Readonly<Record<ItemId, SfxId | null>> = {
  turbo: null, turbo3: null, disc: 'throw', seeker: 'throw', bomb: 'throw', slime: 'drop', shield: 'shield', prism: 'prism', emp: null, comet: 'comet',
};

/** 把比賽事件與車輛狀態轉換為聲音。以玩家（或鏡頭焦點車輛）為聆聽位置。 */
export class RaceAudio {
  private readonly playerEngine: EngineVoice;
  private readonly opponentEngines: readonly EngineVoice[];
  private readonly tires: NoiseLoop;
  private readonly wind: NoiseLoop;
  private readonly rumble: NoiseLoop;
  private readonly status: StatusCues | null;
  private readonly offs: (() => void)[];
  private lastConfirm = -Infinity;
  private warningTimer = 0;
  private rouletteTimer = 0;
  private lastRank = 0;

  constructor(private readonly audio: AudioEngine, private readonly world: RaceWorld, private readonly listener: Kart, private readonly guard: (action: () => void) => void) {
    this.playerEngine = new EngineVoice(audio, 1.12 - listener.mass * 0.14);
    this.opponentEngines = Array.from({ length: OPPONENT_VOICES }, (_, i) => new EngineVoice(audio, 0.92 + i * 0.09));
    this.tires = new NoiseLoop(audio, 'bandpass', 5);
    this.wind = new NoiseLoop(audio, 'bandpass', 0.5);
    this.rumble = new NoiseLoop(audio, 'lowpass', 0.7);
    this.status = listener.isPlayer ? new StatusCues(audio, listener, (id, semitones) => this.play(id, 1, 0, semitones)) : null;
    this.lastRank = listener.rank;
    this.offs = this.bind();
  }

  update(dt: number): void {
    const { listener, world } = this;
    const ratio = Math.abs(listener.speed) / TUNING.topSpeed;
    const racing = world.phase !== 'countdown';
    const revving = !racing && listener.throttleHeld > 0;
    this.playerEngine.update({
      speed: revving ? Math.min(0.7, listener.throttleHeld * 0.6) : ratio * 0.86, throttle: racing ? ratio > 0.05 : revving,
      boosting: listener.boostTime > 0, airborne: !listener.grounded, volume: 1, pan: 0, pitch: listener.shrink > 0 ? SHRUNK_PITCH : 1,
    });
    this.updateOpponents();
    const sliding = listener.grounded && (listener.driftDir !== 0 || listener.spinTime > 0);
    this.tires.update(sliding ? 0.2 : 0, 1500 + ratio * 700 + listener.driftTier * 260);
    // 加速音效與風聲頻段重疊，加速時讓風聲退後
    this.wind.update(clamp(ratio - 0.55, 0, 1) * (listener.boostTime > 0 ? 0.12 : 0.2), 500 + ratio * 900);
    const { ribbon, index, u, lateral } = listener.cursor;
    const offroad = listener.grounded && Math.abs(lateral) > ribbon.value(ribbon.hw, index, u);
    this.rumble.update(offroad ? clamp(ratio, 0, 1) * 0.55 : 0, 260);
    this.updateCues(dt);
    this.status?.update(dt);
  }

  /** 按了道具鍵但手上沒有道具。 */
  deny(): void {
    this.play('denied');
  }

  dispose(): void {
    this.status?.dispose();
    this.offs.forEach((off) => off());
    [this.playerEngine, ...this.opponentEngines, this.tires, this.wind, this.rumble].forEach((voice) => voice.dispose());
  }

  private updateOpponents(): void {
    const { listener, world } = this;
    const nearest = world.karts
      .filter((kart) => kart !== listener)
      .map((kart) => ({ kart, ...this.locate(kart.x, kart.z) }))
      .sort((a, b) => b.volume - a.volume);
    this.opponentEngines.forEach((voice, i) => {
      const entry = nearest[i];
      if (!entry) {
        voice.update({ speed: 0, throttle: false, boosting: false, airborne: false, volume: 0, pan: 0 });
        return;
      }
      const { kart, volume, pan } = entry;
      voice.update({ speed: (Math.abs(kart.speed) / TUNING.topSpeed) * 0.84, throttle: true, boosting: kart.boostTime > 0, airborne: false, volume: volume * volume * 0.5, pan });
    });
  }

  /** 週期性提示音：來襲警告、輪盤、名次上升。 */
  private updateCues(dt: number): void {
    const { listener, world } = this;
    if (!listener.isPlayer) return;
    this.warningTimer -= dt;
    const threat = world.threatDistance(listener);
    if (threat < 75 && this.warningTimer <= 0) {
      this.play('warning');
      this.warningTimer = clamp(threat / 160, 0.09, 0.42);
    }
    this.rouletteTimer -= dt;
    if (listener.rouletteItem && this.rouletteTimer <= 0) {
      this.play('roulette');
      this.rouletteTimer = 0.09;
    }
    if (world.phase === 'racing' && world.time > 3 && listener.rank < this.lastRank) this.play('rankUp');
    this.lastRank = listener.rank;
  }

  private locate(x: number, z: number): { volume: number; pan: number } {
    const dx = x - this.listener.x;
    const dz = z - this.listener.z;
    const distance = Math.hypot(dx, dz);
    const rightX = -Math.cos(this.listener.yaw);
    const rightZ = Math.sin(this.listener.yaw);
    return { volume: clamp(1 - distance / HEARING_RANGE, 0, 1), pan: distance > 0.5 ? clamp(((dx * rightX + dz * rightZ) / distance) * 0.75, -1, 1) : 0 };
  }

  private play(id: SfxId, volume = 1, pan = 0, semitones = 0): void {
    playSound(this.audio, SFX[id], { volume, pan, semitones, output: this.audio.raceBus });
  }

  /** 玩家自己的音效完整播放，其他車輛依距離衰減。 */
  private playFor(kartId: number, id: SfxId, volume = 1): void {
    if (kartId === this.listener.id) {
      this.play(id, volume);
      return;
    }
    const kart = this.world.karts[kartId];
    this.playAt(kart.x, kart.z, id, volume * 0.55);
  }

  private playAt(x: number, z: number, id: SfxId, volume = 1): void {
    const at = this.locate(x, z);
    this.play(id, at.volume * at.volume * volume, at.pan);
  }

  private bind(): (() => void)[] {
    const { events } = this.world;
    // 事件與模擬同步執行，聲音出錯不能中斷比賽
    const on = <T extends SimEvent['type']>(type: T, handler: (event: Extract<SimEvent, { type: T }>) => void): (() => void) => events.on(type, (event) => this.guard(() => handler(event)));
    const mine = (id: number): boolean => id === this.listener.id;
    return [
      on('countdown', () => this.play('countdown')),
      on('go', () => this.play('go')),
      on('hop', (e) => mine(e.kart) && this.play('hop')),
      on('land', (e) => this.playFor(e.kart, 'land', 0.3 + e.impact * 0.7)),
      on('trick', (e) => this.playFor(e.kart, 'trick')),
      on('driftTier', (e) => mine(e.kart) && this.play((['tier1', 'tier2', 'tier3'] as const)[e.tier - 1])),
      on('boost', (e) => this.onBoost(e)),
      on('stall', (e) => this.playFor(e.kart, 'stall')),
      onImpact(this.world, (e) => this.guard(() => {
        if (e.type === 'wallHit') this.playFor(e.kart, 'wall', 0.35 + e.intensity * 0.65);
        else this.playFor(mine(e.b) ? e.b : e.a, 'bump', 0.4 + e.intensity * 0.6);
      })),
      on('hit', (e) => {
        this.playFor(e.kart, 'hit');
        if (mine(e.kart)) this.audio.duck(0.45, 0.5);
        else if (mine(e.by)) this.confirmHit();
      }),
      on('shieldBreak', (e) => this.playFor(e.kart, 'shieldBreak')),
      on('itemBox', (e) => this.playFor(e.kart, 'itemBox')),
      on('itemReady', (e) => mine(e.kart) && this.play('itemReady')),
      on('itemUse', (e) => {
        const id = ITEM_SOUND[e.item];
        if (id) this.playFor(e.kart, id);
      }),
      on('coin', (e) => mine(e.kart) && this.play('coin')),
      on('animalHit', (e) => this.playAt(e.x, e.z, 'bounce')),
      on('bounce', (e) => this.playAt(e.x, e.z, 'bounce')),
      on('explosion', (e) => this.playAt(e.x, e.z, 'explosion', 1.2)),
      on('emp', () => {
        this.play('emp');
        this.audio.duck(0.6, 0.8);
      }),
      on('fall', (e) => this.playFor(e.kart, 'fall')),
      on('respawn', (e) => mine(e.kart) && this.play('respawn')),
      on('lap', (e) => {
        if (!mine(e.kart)) return;
        const finalLap = e.lap === this.world.setup.track.laps - 1;
        this.play(finalLap ? 'finalLap' : 'lap');
        if (!finalLap) return;
        this.audio.duck(0.7, 0.6);
        this.audio.setTempo(FINAL_LAP_TEMPO);
      }),
      on('finish', (e) => {
        if (!mine(e.kart)) return;
        const { theme } = this.world.setup.track;
        this.play(finishSound(e.rank), 1, 0, tonicOffset(THEME_SONG[theme.id]));
        this.audio.playSong('results', RESULTS_DELAY);
      }),
    ];
  }

  private onBoost({ kart, kind, power }: Extract<SimEvent, { type: 'boost' }>): void {
    if (kind !== 'drift') {
      this.playFor(kart, kind === 'item' || kind === 'start' ? 'bigBoost' : 'boost');
      return;
    }
    const tier = driftTierOf(power);
    this.playFor(kart, DRIFT_SOUND[tier - 1]);
    if (tier === DRIFT_SOUND.length && kart === this.listener.id) this.audio.duck(0.25, 0.3);
  }

  private confirmHit(): void {
    if (this.world.time - this.lastConfirm < CONFIRM_GAP) return;
    this.lastConfirm = this.world.time;
    this.play('hitConfirm');
  }
}
