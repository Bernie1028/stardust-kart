import type { AudioEngine } from '../AudioEngine';

export interface Tone {
  readonly type?: OscillatorType;
  readonly from: number;
  readonly to?: number;
  readonly duration: number;
  readonly gain: number;
  readonly delay?: number;
}

export interface Burst {
  readonly filter: BiquadFilterType;
  readonly from: number;
  readonly to?: number;
  readonly q?: number;
  readonly duration: number;
  readonly gain: number;
  readonly delay?: number;
}

export interface Sound {
  readonly tones?: readonly Tone[];
  readonly bursts?: readonly Burst[];
}

export interface PlayOptions {
  readonly volume?: number;
  readonly pan?: number;
  /** 移調的半音數，只影響音調層。 */
  readonly semitones?: number;
  /** 預設為介面音效的匯流排；比賽中的聲音使用 raceBus，暫停時才會靜音。 */
  readonly output?: AudioNode;
}

/** 播放一個由音調與噪音層組成的音效。 */
export const playSound = (audio: AudioEngine, sound: Sound, { volume = 1, pan = 0, semitones = 0, output: bus = audio.sfxBus }: PlayOptions = {}): void => {
  const { context } = audio;
  if (context.state !== 'running' || volume < 0.01) return;
  const now = context.currentTime;
  const pitch = 2 ** (semitones / 12);
  const output = context.createStereoPanner();
  output.pan.value = pan;
  output.connect(bus);

  const shaped = (gain: number, start: number, duration: number): GainNode => {
    const node = context.createGain();
    node.gain.setValueAtTime(0.0001, start);
    node.gain.linearRampToValueAtTime(gain * volume, start + Math.min(0.008, duration * 0.2));
    node.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    node.connect(output);
    return node;
  };

  for (const t of sound.tones ?? []) {
    const start = now + (t.delay ?? 0);
    const osc = context.createOscillator();
    osc.type = t.type ?? 'sine';
    osc.frequency.setValueAtTime(t.from * pitch, start);
    if (t.to) osc.frequency.exponentialRampToValueAtTime(t.to * pitch, start + t.duration);
    osc.connect(shaped(t.gain, start, t.duration));
    osc.start(start);
    osc.stop(start + t.duration + 0.02);
  }
  for (const b of sound.bursts ?? []) {
    const start = now + (b.delay ?? 0);
    const source = context.createBufferSource();
    source.buffer = audio.noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = b.filter;
    filter.Q.value = b.q ?? 0.8;
    filter.frequency.setValueAtTime(b.from, start);
    if (b.to) filter.frequency.exponentialRampToValueAtTime(b.to, start + b.duration);
    source.connect(filter).connect(shaped(b.gain, start, b.duration));
    source.start(start, Math.random() * 0.6);
    source.stop(start + b.duration + 0.02);
  }
};
