import {
  playArp, playBass, playChord, playCrash, playHat, playKick, playLead, playSnare, type InstrumentRack,
} from './instruments';
import { parseChords, parseLead, STEPS_PER_BAR, voiceChord, type Chord, type MelodyNote } from './theory';
import type { Song } from './types';

interface CompiledBar {
  readonly chord: Chord;
  readonly notes: readonly MelodyNote[];
  readonly playLead: boolean;
  /** 同一段落第幾次演奏，用來決定是否加和聲。 */
  readonly repeat: number;
  readonly sectionStart: boolean;
  readonly sectionEnd: boolean;
}

const LEVEL = { lead: 0.2, bass: 0.27, stab: 0.13, pluck: 0.13, pad: 0.15, arp: 0.055, kick: 0.62, snare: 0.32, hat: 0.1 } as const;
const BASS_INTERVALS: Readonly<Record<string, number>> = { '1': 0, '3': 4, '5': 7, '8': 12 };
const BASS_LOW = 33;
const CHORD_LOW = 57;
const ARP_LOW = 69;

const compile = (song: Song): CompiledBar[] => {
  const seen = new Map<string, number>();
  return song.order.flatMap((entry) => {
    const silent = entry.startsWith('-');
    const id = silent ? entry.slice(1) : entry;
    const section = song.sections[id];
    const chords = parseChords(section);
    const lead = parseLead(section.lead);
    const repeat = seen.get(id) ?? 0;
    if (!silent) seen.set(id, repeat + 1);
    return chords.map((chord, i): CompiledBar => ({
      chord, notes: lead[i] ?? [], playLead: !silent, repeat, sectionStart: i === 0, sectionEnd: i === chords.length - 1,
    }));
  });
};

/** 逐格排程樂曲。不持有計時器，由呼叫端決定要排到哪個時間點。 */
export class Sequencer {
  /** 最後一圈會提高速度。 */
  tempoScale = 1;
  private readonly bars: readonly CompiledBar[];
  private step = 0;
  private nextTime: number;

  constructor(private readonly rack: InstrumentRack, private readonly song: Song, startTime: number) {
    this.bars = compile(song);
    this.nextTime = startTime;
  }

  /** 樂曲完整循環一次的秒數。 */
  get loopDuration(): number {
    return this.bars.length * STEPS_PER_BAR * this.stepDuration;
  }

  scheduleUntil(time: number): void {
    // 分頁被暫停後恢復時，直接跳到現在，不補播落後的音符
    if (this.nextTime < this.rack.context.currentTime - 0.2) this.nextTime = this.rack.context.currentTime + 0.05;
    while (this.nextTime < time) {
      const swing = this.step % 2 === 1 ? this.song.swing * this.stepDuration : 0;
      this.playStep(this.step, this.nextTime + swing);
      this.nextTime += this.stepDuration;
      this.step = (this.step + 1) % (this.bars.length * STEPS_PER_BAR);
    }
  }

  private get stepDuration(): number {
    return 60 / (this.song.bpm * this.tempoScale) / 4;
  }

  private playStep(step: number, time: number): void {
    const bar = this.bars[Math.floor(step / STEPS_PER_BAR)];
    const i = step % STEPS_PER_BAR;
    this.playDrums(bar, i, time);
    this.playBacking(bar, i, time);
    if (bar.playLead) this.playMelody(bar, i, time);
  }

  private playDrums(bar: CompiledBar, i: number, time: number): void {
    const { drums } = this.song;
    const accent = (pattern: string): number => (pattern[i] === 'x' ? 1 : pattern[i] === 'o' ? 0.5 : 0);
    const { rack } = this;
    if (bar.sectionStart && i === 0) playCrash(rack, time, 0.12);
    // 段落最後一小節加入過門
    if (bar.sectionEnd && i >= 12) {
      playSnare(rack, time, LEVEL.snare * (0.55 + (i - 12) * 0.15));
      return;
    }
    if (accent(drums.kick)) playKick(rack, time, LEVEL.kick * accent(drums.kick));
    if (accent(drums.snare)) playSnare(rack, time, LEVEL.snare * accent(drums.snare));
    if (accent(drums.hat)) playHat(rack, time, LEVEL.hat * accent(drums.hat));
  }

  private playBacking(bar: CompiledBar, i: number, time: number): void {
    const { rack, song } = this;
    const { chord } = bar;
    const bassStep = song.bass[i];
    if (bassStep !== '.') {
      const third = chord.intervals[1];
      const interval = bassStep === '3' ? third : BASS_INTERVALS[bassStep];
      const root = BASS_LOW + ((chord.root - (BASS_LOW % 12) + 12) % 12);
      playBass(rack, root + interval, { time, duration: this.sustain(song.bass, i) * this.stepDuration * 0.85, gain: LEVEL.bass });
    }
    if (song.comp.pattern[i] === 'x') {
      const duration = this.sustain(song.comp.pattern, i) * this.stepDuration;
      playChord(rack, song.comp.voice, voiceChord(chord, CHORD_LOW), { time, duration, gain: LEVEL[song.comp.voice] * (bar.playLead ? 1 : 1.25) });
    }
    if (song.arp && song.arp[i] !== '.') {
      const notes = voiceChord(chord, ARP_LOW);
      const n = Number(song.arp[i]);
      const midi = notes[n % notes.length] + (n >= notes.length ? 12 : 0);
      playArp(rack, midi, { time, duration: this.stepDuration, gain: LEVEL.arp * (bar.playLead ? 1 : 1.7) });
    }
  }

  private playMelody(bar: CompiledBar, i: number, time: number): void {
    for (const note of bar.notes) {
      if (note.step !== i) continue;
      const options = { time, duration: note.length * this.stepDuration, gain: LEVEL.lead * (i % 4 === 0 ? 1 : 0.86) };
      playLead(this.rack, this.song.lead, note.midi, options);
      if (this.song.harmony && bar.repeat > 0) {
        playLead(this.rack, this.song.lead, this.harmonyBelow(note.midi, bar.chord), { ...options, gain: options.gain * 0.5 });
      }
    }
  }

  /** 取主旋律下方最近的和弦內音作為和聲。 */
  private harmonyBelow(midi: number, chord: Chord): number {
    const tones = chord.intervals.map((interval) => (chord.root + interval) % 12);
    for (let candidate = midi - 3; candidate > midi - 12; candidate--) if (tones.includes(candidate % 12)) return candidate;
    return midi - 12;
  }

  private sustain(pattern: string, from: number): number {
    let length = 1;
    while (from + length < STEPS_PER_BAR && pattern[from + length] === '.') length++;
    return length;
  }
}
