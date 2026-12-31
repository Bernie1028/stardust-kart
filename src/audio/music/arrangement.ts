import { noteKey, type Note } from './instruments';
import { parseChords, parseLead, STEPS_PER_BAR, voiceChord, type Chord, type MelodyNote } from './theory';
import type { Song } from './types';

export interface CompiledBar {
  readonly chord: Chord;
  readonly notes: readonly MelodyNote[];
  readonly playLead: boolean;
  /** 同一段落第幾次演奏，用來決定是否加和聲。 */
  readonly repeat: number;
  readonly sectionStart: boolean;
  readonly sectionEnd: boolean;
}

const LEVEL = { lead: 0.2, bass: 0.27, stab: 0.13, pluck: 0.13, pad: 0.15, arp: 0.055 } as const;
const BASS_INTERVALS: Readonly<Record<string, number>> = { '1': 0, '3': 4, '5': 7, '8': 12 };
const BASS_LOW = 33;
const CHORD_LOW = 57;
const ARP_LOW = 69;

export const compileSong = (song: Song): CompiledBar[] => {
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

/** 原速下一格（十六分音符）的秒數。 */
export const stepSeconds = (song: Song): number => 60 / song.bpm / 4;

/** 節奏型中的音持續到下一個音之前。 */
const sustain = (pattern: string, from: number): number => {
  let length = 1;
  while (from + length < STEPS_PER_BAR && pattern[from + length] === '.') length++;
  return length;
};

/** 取主旋律下方最近的和弦內音作為和聲。 */
const harmonyBelow = (midi: number, chord: Chord): number => {
  const tones = chord.intervals.map((interval) => (chord.root + interval) % 12);
  for (let candidate = midi - 3; candidate > midi - 12; candidate--) if (tones.includes(candidate % 12)) return candidate;
  return midi - 12;
};

const backingAt = (song: Song, { chord, playLead }: CompiledBar, i: number): Note[] => {
  const step = stepSeconds(song);
  const notes: Note[] = [];
  const bassStep = song.bass[i];
  if (bassStep !== '.') {
    const interval = bassStep === '3' ? chord.intervals[1] : BASS_INTERVALS[bassStep];
    const root = BASS_LOW + ((chord.root - (BASS_LOW % 12) + 12) % 12);
    notes.push({ voice: 'bass', midis: [root + interval], duration: sustain(song.bass, i) * step * 0.85, gain: LEVEL.bass });
  }
  const { pattern, voice } = song.comp;
  if (pattern[i] === 'x') {
    notes.push({ voice, midis: voiceChord(chord, CHORD_LOW), duration: sustain(pattern, i) * step, gain: LEVEL[voice] * (playLead ? 1 : 1.25) });
  }
  if (song.arp && song.arp[i] !== '.') {
    const tones = voiceChord(chord, ARP_LOW);
    const n = Number(song.arp[i]);
    const midi = tones[n % tones.length] + (n >= tones.length ? 12 : 0);
    notes.push({ voice: 'arp', midis: [midi], duration: step, gain: LEVEL.arp * (playLead ? 1 : 1.7) });
  }
  return notes;
};

const melodyAt = (song: Song, bar: CompiledBar, i: number): Note[] => bar.notes.filter((note) => note.step === i).flatMap((note) => {
  const lead: Note = { voice: song.lead, midis: [note.midi], duration: note.length * stepSeconds(song), gain: LEVEL.lead * (i % 4 === 0 ? 1 : 0.86) };
  if (!song.harmony || bar.repeat === 0) return [lead];
  return [lead, { ...lead, midis: [harmonyBelow(note.midi, bar.chord)], gain: lead.gain * 0.5 }];
});

/** 某小節第 i 格開始的所有音符（不含鼓組）。長度以原速計算。 */
export const notesAt = (song: Song, bar: CompiledBar, i: number): Note[] => [...backingAt(song, bar, i), ...(bar.playLead ? melodyAt(song, bar, i) : [])];

/** 整首樂曲用到的音符，每種只列一次。 */
export const songNotes = (song: Song): Note[] => {
  const unique = new Map<string, Note>();
  for (const bar of compileSong(song)) {
    for (let i = 0; i < STEPS_PER_BAR; i++) for (const note of notesAt(song, bar, i)) if (!unique.has(noteKey(note))) unique.set(noteKey(note), note);
  }
  return [...unique.values()];
};
