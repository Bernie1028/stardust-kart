import { midiToFrequency } from './theory';
import type { LeadVoice } from './types';

type Voice = LeadVoice | 'bass' | 'arp' | 'stab' | 'pad' | 'pluck';

/** 一個音符或和弦；時間單位為秒。 */
export interface Note {
  readonly voice: Voice;
  readonly midis: readonly number[];
  readonly duration: number;
  readonly gain: number;
}

/** 可在即時或離線 AudioContext 上使用的樂器組。 */
export interface InstrumentRack {
  readonly context: BaseAudioContext;
  readonly output: AudioNode;
  /** 送往殘響 / 延遲的匯流排。 */
  readonly send: AudioNode;
  readonly noise: AudioBuffer;
}

interface VoiceOptions {
  readonly time: number;
  readonly duration: number;
  readonly gain: number;
}

const envelope = (rack: InstrumentRack, { time, duration, gain }: VoiceOptions, attack: number, release: number, sustain = 0.7, sendLevel = 0.2): GainNode => {
  const node = rack.context.createGain();
  const hold = Math.max(attack + 0.01, duration);
  node.gain.setValueAtTime(0.0001, time);
  node.gain.linearRampToValueAtTime(gain, time + attack);
  node.gain.linearRampToValueAtTime(gain * sustain, time + hold);
  node.gain.exponentialRampToValueAtTime(0.0001, time + hold + release);
  node.connect(rack.output);
  if (sendLevel > 0) {
    const send = rack.context.createGain();
    send.gain.value = sendLevel;
    node.connect(send).connect(rack.send);
  }
  return node;
};

const oscillator = (
  rack: InstrumentRack, type: OscillatorType, frequency: number, detune: number, start: number, stop: number, target: AudioNode, gain = 1,
): OscillatorNode => {
  const osc = rack.context.createOscillator();
  osc.type = type;
  osc.frequency.value = frequency;
  osc.detune.value = detune;
  if (gain === 1) osc.connect(target);
  else {
    const g = rack.context.createGain();
    g.gain.value = gain;
    osc.connect(g).connect(target);
  }
  osc.start(start);
  osc.stop(stop);
  return osc;
};

const lowpass = (rack: InstrumentRack, target: AudioNode, time: number, from: number, to: number, fall: number, q = 0.8): BiquadFilterNode => {
  const filter = rack.context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, time);
  filter.frequency.exponentialRampToValueAtTime(to, time + fall);
  filter.connect(target);
  return filter;
};

type LeadPlayer = (rack: InstrumentRack, midi: number, options: VoiceOptions) => void;

/** 敲擊類音色：基音加非整數倍泛音，快速衰減。 */
const mallet = (partials: readonly (readonly [number, number, number])[], sendLevel: number): LeadPlayer => (rack, midi, { time, gain }) => {
  const f = midiToFrequency(midi);
  for (const [ratio, level, decay] of partials) {
    const node = envelope(rack, { time, duration: 0.012, gain: gain * level }, 0.003, decay, 0.9, sendLevel);
    oscillator(rack, 'sine', f * ratio, 0, time, time + decay + 0.1, node);
  }
};

const LEADS: Readonly<Record<LeadVoice, LeadPlayer>> = {
  marimba: mallet([[1, 1, 0.42], [3.93, 0.3, 0.12], [2, 0.18, 0.25], [9.2, 0.07, 0.05]], 0.22),
  bell: mallet([[1, 0.85, 1.3], [2.01, 0.35, 0.9], [3.01, 0.18, 0.6], [5.4, 0.1, 0.3]], 0.5),
  epiano: (rack, midi, options) => {
    const { time, duration, gain } = options;
    const f = midiToFrequency(midi);
    const node = envelope(rack, { ...options, duration: duration * 0.9 }, 0.006, 0.25, 0.35, 0.28);
    const carrier = oscillator(rack, 'sine', f, 0, time, time + duration + 0.4, node);
    const depth = rack.context.createGain();
    depth.gain.setValueAtTime(f * 1.4 * gain * 4, time);
    depth.gain.exponentialRampToValueAtTime(1, time + 0.35);
    oscillator(rack, 'sine', f * 2, 0, time, time + duration + 0.4, depth);
    depth.connect(carrier.frequency);
  },
  brass: (rack, midi, options) => {
    const { time, duration } = options;
    const stop = time + duration + 0.2;
    const f = midiToFrequency(midi);
    const node = envelope(rack, { ...options, duration: duration * 0.88, gain: options.gain * 0.6 }, 0.025, 0.1, 0.78, 0.24);
    const filter = lowpass(rack, node, time, f * 6, f * 3.2, 0.22, 1.2);
    for (const detune of [-7, 6]) oscillator(rack, 'sawtooth', f, detune, time, stop, filter, 0.6);
    oscillator(rack, 'square', f / 2, 0, time, stop, filter, 0.2);
  },
  saw: (rack, midi, options) => {
    const { time, duration } = options;
    const stop = time + duration + 0.3;
    const f = midiToFrequency(midi);
    const node = envelope(rack, { ...options, duration: duration * 0.92, gain: options.gain * 0.55 }, 0.012, 0.18, 0.7, 0.36);
    const filter = lowpass(rack, node, time, 6500, 2600, 0.3, 1.6);
    for (const detune of [-12, 0, 11]) {
      const osc = oscillator(rack, 'sawtooth', f, detune, time, stop, filter, 0.45);
      // 長音加入抖音
      if (duration > 0.35) {
        const lfo = rack.context.createGain();
        lfo.gain.setValueAtTime(0, time + 0.18);
        lfo.gain.linearRampToValueAtTime(14, time + 0.4);
        oscillator(rack, 'sine', 5.6, 0, time, stop, lfo);
        lfo.connect(osc.detune);
      }
    }
  },
};

const playBass = (rack: InstrumentRack, midi: number, options: VoiceOptions): void => {
  const { time, duration } = options;
  const f = midiToFrequency(midi);
  const node = envelope(rack, options, 0.005, 0.06, 0.65, 0);
  const filter = lowpass(rack, node, time, 1100, 260, 0.16, 2.5);
  oscillator(rack, 'sawtooth', f, 0, time, time + duration + 0.12, filter, 0.6);
  oscillator(rack, 'triangle', f, 0, time, time + duration + 0.12, node, 0.8);
};

const playChord = (rack: InstrumentRack, voice: 'stab' | 'pad' | 'pluck', notes: readonly number[], options: VoiceOptions): void => {
  const { time, duration, gain } = options;
  const each = gain / Math.sqrt(notes.length);
  if (voice === 'pad') {
    const node = envelope(rack, { ...options, gain: each }, 0.25, 0.5, 0.85, 0.5);
    const filter = lowpass(rack, node, time, 900, 1700, duration, 0.6);
    for (const midi of notes) for (const d of [-9, 8]) oscillator(rack, 'sawtooth', midiToFrequency(midi), d, time, time + duration + 0.6, filter, 0.4);
    return;
  }
  const short = voice === 'stab' ? 0.07 : 0.03;
  const node = envelope(rack, { time, duration: short, gain: each }, 0.004, voice === 'stab' ? 0.08 : 0.16, 0.7, 0.16);
  const filter = lowpass(rack, node, time, voice === 'stab' ? 3800 : 2800, 900, 0.14, 1);
  for (const midi of notes) oscillator(rack, voice === 'stab' ? 'square' : 'sawtooth', midiToFrequency(midi), 0, time, time + 0.35, filter, 0.5);
};

const playArp = (rack: InstrumentRack, midi: number, options: VoiceOptions): void => {
  const node = envelope(rack, { ...options, duration: 0.05 }, 0.003, 0.14, 0.6, 0.35);
  const filter = lowpass(rack, node, options.time, 3400, 1100, 0.12, 2);
  oscillator(rack, 'square', midiToFrequency(midi), 0, options.time, options.time + 0.25, filter, 0.6);
};

const noiseHit = (rack: InstrumentRack, time: number, gain: number, decay: number, type: BiquadFilterType, frequency: number, sendLevel = 0): void => {
  const source = rack.context.createBufferSource();
  source.buffer = rack.noise;
  const filter = rack.context.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  const node = envelope(rack, { time, duration: 0.002, gain }, 0.001, decay, 1, sendLevel);
  source.connect(filter).connect(node);
  // 隨機起點避免每次敲擊完全相同
  source.start(time, Math.random() * 0.5, decay + 0.1);
};

export const playKick = (rack: InstrumentRack, time: number, gain: number): void => {
  const node = envelope(rack, { time, duration: 0.03, gain }, 0.001, 0.2, 0.9, 0);
  const osc = oscillator(rack, 'sine', 150, 0, time, time + 0.35, node);
  osc.frequency.setValueAtTime(165, time);
  osc.frequency.exponentialRampToValueAtTime(46, time + 0.11);
  noiseHit(rack, time, gain * 0.25, 0.015, 'highpass', 2500);
};

export const playSnare = (rack: InstrumentRack, time: number, gain: number): void => {
  noiseHit(rack, time, gain * 0.8, 0.14, 'highpass', 1500, 0.18);
  const node = envelope(rack, { time, duration: 0.01, gain: gain * 0.55 }, 0.001, 0.1, 0.8, 0);
  const osc = oscillator(rack, 'triangle', 200, 0, time, time + 0.2, node);
  osc.frequency.exponentialRampToValueAtTime(140, time + 0.08);
};

export const playHat = (rack: InstrumentRack, time: number, gain: number): void => noiseHit(rack, time, gain, 0.035, 'highpass', 7800);
export const playCrash = (rack: InstrumentRack, time: number, gain: number): void => noiseHit(rack, time, gain, 0.9, 'highpass', 5200, 0.3);

/** 送往殘響與延遲的比例，需與各音色 envelope 的 sendLevel 相同。 */
export const SEND_LEVEL: Readonly<Record<Voice, number>> = {
  marimba: 0.22, bell: 0.5, epiano: 0.28, brass: 0.24, saw: 0.36, bass: 0, arp: 0.35, stab: 0.16, pad: 0.5, pluck: 0.16,
};

/** 音量歸零後才結束的餘音（秒）。 */
const TAIL: Readonly<Record<Voice, number>> = {
  marimba: 0.54, bell: 1.42, epiano: 0.4, brass: 0.2, saw: 0.3, bass: 0.12, arp: 0.25, stab: 0.35, pad: 0.6, pluck: 0.35,
};
export const noteSeconds = ({ voice, duration }: Note): number => duration + TAIL[voice];

/** 音色隨力度改變的樂器；其餘只差在音量。 */
const isVelocitySensitive = (voice: Voice): boolean => voice === 'epiano';
/** 聲音相同（最多只差音量）的音符有相同的鍵。 */
export const noteKey = ({ voice, midis, duration, gain }: Note): string => [voice, midis.join('+'), duration.toFixed(4), isVelocitySensitive(voice) ? gain.toFixed(4) : ''].join('|');

/** 以振盪器即時合成一個音符。 */
export const playNote = (rack: InstrumentRack, { voice, midis, duration, gain }: Note, time: number): void => {
  const options = { time, duration, gain };
  if (voice === 'bass') playBass(rack, midis[0], options);
  else if (voice === 'arp') playArp(rack, midis[0], options);
  else if (voice === 'stab' || voice === 'pad' || voice === 'pluck') playChord(rack, voice, midis, options);
  else LEADS[voice](rack, midis[0], options);
};
