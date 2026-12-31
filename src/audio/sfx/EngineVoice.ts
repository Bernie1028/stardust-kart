import { clamp } from '../../core/math';
import type { AudioEngine } from '../AudioEngine';

const IDLE_FREQUENCY = 46;
const GEARS = 4;
const SMOOTH = 0.045;
/** 音量歸零這麼久（秒）後停止運算，聽不到的引擎不占用資源。 */
const SLEEP_AFTER = 0.4;

export interface EngineState {
  /** 0 到 1.5 左右的速度比例 */
  readonly speed: number;
  readonly throttle: boolean;
  readonly boosting: boolean;
  readonly airborne: boolean;
  readonly volume: number;
  readonly pan: number;
  /** 音高倍率，縮小時會變尖。 */
  readonly pitch?: number;
}

/** 一具引擎聲：雙鋸齒波加次諧波，並以檔位模擬轉速起落。 */
export class EngineVoice {
  private readonly oscillators: readonly { node: OscillatorNode; ratio: number }[];
  private readonly filter: BiquadFilterNode;
  private readonly gain: GainNode;
  private readonly panner: StereoPannerNode;
  private silentSince = Infinity;
  private isConnected = true;

  constructor(private readonly audio: AudioEngine, private readonly character: number) {
    const { context } = audio;
    this.filter = context.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = 1.4;
    this.gain = context.createGain();
    this.gain.gain.value = 0;
    this.panner = context.createStereoPanner();
    this.filter.connect(this.gain).connect(this.panner).connect(audio.raceBus);
    const layers: [OscillatorType, number, number][] = [['sawtooth', 1, 0.5], ['sawtooth', 1.502, 0.22], ['square', 0.5, 0.36], ['triangle', 3.01, 0.12]];
    this.oscillators = layers.map(([type, ratio, level]) => {
      const node = context.createOscillator();
      node.type = type;
      const mix = context.createGain();
      mix.gain.value = level;
      node.connect(mix).connect(this.filter);
      node.start();
      return { node, ratio };
    });
  }

  update({ speed, throttle, boosting, airborne, volume, pan, pitch = 1 }: EngineState): void {
    const now = this.audio.context.currentTime;
    this.sleepWhenSilent(volume, now);
    if (!this.isConnected) return;
    const position = clamp(speed, 0, 0.999) * GEARS;
    const gear = Math.floor(position);
    const rpm = 0.32 + (position - gear) * 0.5 + gear * 0.17;
    const surge = (boosting ? 1.22 : 1) * (airborne ? 1.12 : 1) * (throttle ? 1 : 0.86);
    const frequency = IDLE_FREQUENCY * this.character * (1 + rpm * 2.1) * surge * pitch;
    for (const { node, ratio } of this.oscillators) node.frequency.setTargetAtTime(frequency * ratio, now, SMOOTH);
    this.filter.frequency.setTargetAtTime(340 + rpm * 1100 + (throttle ? 520 : 0) + (boosting ? 900 : 0), now, SMOOTH);
    this.gain.gain.setTargetAtTime(volume * (throttle ? 0.1 : 0.06), now, SMOOTH);
    this.panner.pan.setTargetAtTime(pan, now, SMOOTH);
  }

  private sleepWhenSilent(volume: number, now: number): void {
    if (volume > 0) {
      this.silentSince = Infinity;
      if (!this.isConnected) this.panner.connect(this.audio.raceBus);
      this.isConnected = true;
      return;
    }
    this.silentSince = Math.min(this.silentSince, now);
    if (!this.isConnected || now - this.silentSince < SLEEP_AFTER) return;
    this.panner.disconnect();
    this.isConnected = false;
  }

  dispose(): void {
    const now = this.audio.context.currentTime;
    this.gain.gain.setTargetAtTime(0, now, 0.05);
    for (const { node } of this.oscillators) node.stop(now + 0.3);
    window.setTimeout(() => this.panner.disconnect(), 400);
  }
}

/** 持續播放的濾波噪音，用於輪胎摩擦、風聲與草地。 */
export class NoiseLoop {
  private readonly source: AudioBufferSourceNode;
  private readonly filter: BiquadFilterNode;
  private readonly gain: GainNode;

  constructor(private readonly audio: AudioEngine, type: BiquadFilterType, q: number) {
    const { context } = audio;
    this.source = context.createBufferSource();
    this.source.buffer = audio.noise;
    this.source.loop = true;
    this.filter = context.createBiquadFilter();
    this.filter.type = type;
    this.filter.Q.value = q;
    this.gain = context.createGain();
    this.gain.gain.value = 0;
    this.source.connect(this.filter).connect(this.gain).connect(audio.raceBus);
    this.source.start();
  }

  update(gain: number, frequency: number): void {
    const now = this.audio.context.currentTime;
    this.gain.gain.setTargetAtTime(gain, now, 0.05);
    this.filter.frequency.setTargetAtTime(frequency, now, 0.05);
  }

  dispose(): void {
    const now = this.audio.context.currentTime;
    this.gain.gain.setTargetAtTime(0, now, 0.05);
    this.source.stop(now + 0.3);
  }
}
