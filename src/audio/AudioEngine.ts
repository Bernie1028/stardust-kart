import type { InstrumentRack } from './music/instruments';
import { NoteBank } from './music/NoteBank';
import { Sequencer } from './music/Sequencer';
import { SONGS } from './music/songs';
import type { SongId } from './music/types';
import { PlaybackKeeper } from './PlaybackKeeper';

const LOOKAHEAD = 0.25;
const FADE = 0.35;
/** 保留最近幾首的音符庫；每首約 5 到 13 MB。 */
const MAX_BANKS = 3;
/** 混音基準：音效需要清楚蓋過配樂。 */
const MUSIC_LEVEL = 0.72;
const SFX_LEVEL = 1.7;
/** 暫停時配樂降低音量但不停止，調整音量才聽得到變化。 */
const PAUSED_MUSIC = 0.4;

export const createNoiseBuffer = (context: BaseAudioContext): AudioBuffer => {
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
};

/** 以衰減噪音合成殘響脈衝。 */
const createImpulse = (context: BaseAudioContext, seconds: number): AudioBuffer => {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3.2;
  }
  return buffer;
};

/** 硬限幅：沒有設定 knee 時預設為 30dB，瞬間峰值會穿過去而破音。 */
export const limitPeaks = (limiter: DynamicsCompressorNode): void => {
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.18;
};
/** 抵消壓縮器自動補償的增益，並為瞬間峰值留餘裕。 */
export const LIMITER_TRIM = 0.8;

interface LiveRack extends InstrumentRack {
  readonly output: GainNode;
  /** 停止殘響與延遲的運算；延遲會自我回授，不主動拆開就可能一直占用資源。 */
  dispose(): void;
}

/** 建立樂器輸出與空間效果。 */
const createRack = (context: BaseAudioContext, output: GainNode, noise: AudioBuffer): LiveRack => {
  const send = context.createGain();
  const reverb = context.createConvolver();
  reverb.buffer = createImpulse(context, 1.6);
  const wet = context.createGain();
  wet.gain.value = 0.5;
  send.connect(reverb).connect(wet).connect(output);
  const delay = context.createDelay(1);
  delay.delayTime.value = 0.28;
  const feedback = context.createGain();
  feedback.gain.value = 0.28;
  const echo = context.createGain();
  echo.gain.value = 0.22;
  send.connect(delay).connect(feedback).connect(delay);
  delay.connect(echo).connect(output);
  const dispose = (): void => [output, send, reverb, wet, delay, feedback, echo].forEach((node) => node.disconnect());
  return { context, output, send, noise, dispose };
};

/** 音訊總控：混音匯流排、音量與配樂播放。 */
export class AudioEngine {
  readonly context: AudioContext;
  /** 所有音效的總音量；介面音效直接接在這裡。 */
  readonly sfxBus: GainNode;
  /** 比賽中的音效，暫停時單獨靜音。 */
  readonly raceBus: GainNode;
  readonly noise: AudioBuffer;
  private readonly keeper: PlaybackKeeper;
  private readonly musicBus: GainNode;
  private readonly musicDuck: GainNode;
  private readonly musicPause: GainNode;
  private sequencer: Sequencer | null = null;
  private readonly banks = new Map<SongId, NoteBank>();
  private rack: LiveRack | null = null;
  private currentSong: SongId | null = null;

  /** 手機運算較慢，latencyHint 用 balanced 換取較大的緩衝，避免聲音中斷。 */
  constructor(musicVolume: number, sfxVolume: number, latencyHint: AudioContextLatencyCategory = 'interactive') {
    this.context = new AudioContext({ latencyHint });
    this.keeper = new PlaybackKeeper(this.context);
    const limiter = this.context.createDynamicsCompressor();
    limitPeaks(limiter);
    const trim = this.context.createGain();
    trim.gain.value = LIMITER_TRIM;
    limiter.connect(trim).connect(this.context.destination);
    this.musicBus = this.context.createGain();
    this.musicDuck = this.context.createGain();
    this.sfxBus = this.context.createGain();
    this.raceBus = this.context.createGain();
    this.musicPause = this.context.createGain();
    this.musicBus.connect(this.musicDuck).connect(this.musicPause).connect(limiter);
    this.raceBus.connect(this.sfxBus);
    this.sfxBus.connect(limiter);
    this.noise = createNoiseBuffer(this.context);
    this.setVolumes(musicVolume, sfxVolume);
  }

  /** 排定接下來一小段配樂；需由外部定時呼叫，間隔要短於 LOOKAHEAD。 */
  scheduleMusic(): void {
    if (this.context.state === 'running') this.sequencer?.scheduleUntil(this.context.currentTime + LOOKAHEAD);
  }

  /** 音訊被系統打斷時自動恢復；需由外部定時呼叫。 */
  keepPlaying(): void {
    this.keeper.tick();
  }

  /** 瀏覽器規定需由使用者操作觸發；重複呼叫無害。 */
  unlock(): void {
    this.keeper.unlock();
  }

  setVolumes(music: number, sfx: number): void {
    const now = this.context.currentTime;
    this.musicBus.gain.setTargetAtTime(music * music * MUSIC_LEVEL, now, 0.03);
    this.sfxBus.gain.setTargetAtTime(sfx * sfx * SFX_LEVEL, now, 0.03);
  }

  /** 離開頁面時停止一切聲音並保留播放位置。 */
  setSuspended(suspended: boolean): void {
    this.keeper.setActive(!suspended);
  }

  /** 比賽暫停：比賽音效靜音、配樂轉小，介面音效照常。 */
  setRacePaused(paused: boolean): void {
    const now = this.context.currentTime;
    this.raceBus.gain.setTargetAtTime(paused ? 0 : 1, now, 0.03);
    this.musicPause.gain.setTargetAtTime(paused ? PAUSED_MUSIC : 1, now, 0.08);
  }

  /** 重要音效出現時短暫壓低配樂。 */
  duck(amount: number, seconds: number): void {
    const { gain } = this.musicDuck;
    const now = this.context.currentTime;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(1 - amount, now, 0.03);
    gain.setTargetAtTime(1, now + seconds, 0.25);
  }

  playSong(id: SongId | null, delay = 0.05): void {
    if (id === this.currentSong) return;
    this.currentSong = id;
    const now = this.context.currentTime;
    const previous = this.rack;
    if (previous) {
      previous.output.gain.setTargetAtTime(0, now, FADE / 3);
      window.setTimeout(() => previous.dispose(), 2500);
    }
    this.sequencer = null;
    this.rack = null;
    if (!id) return;
    const output = this.context.createGain();
    output.connect(this.musicBus);
    this.rack = createRack(this.context, output, this.noise);
    this.sequencer = new Sequencer(this.rack, SONGS[id], now + delay, this.bankOf(id));
  }

  private bankOf(id: SongId): NoteBank {
    const bank = this.banks.get(id) ?? new NoteBank(this.context.sampleRate, this.noise, SONGS[id]);
    // 重新放入以維持最近使用的順序
    this.banks.delete(id);
    this.banks.set(id, bank);
    if (this.banks.size > MAX_BANKS) this.banks.delete([...this.banks.keys()][0]);
    void bank.prepare();
    return bank;
  }

  setTempo(scale: number): void {
    if (this.sequencer) this.sequencer.tempoScale = scale;
  }
}
