import type { Section } from './types';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS: Readonly<Record<string, string>> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
const QUALITIES: Readonly<Record<string, readonly number[]>> = {
  '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11],
};

export const STEPS_PER_BAR = 16;

export interface Chord {
  /** 根音音級 0 到 11。 */
  readonly root: number;
  readonly intervals: readonly number[];
}

export interface MelodyNote {
  readonly step: number;
  readonly length: number;
  readonly midi: number;
}

const pitchClass = (name: string): number => {
  const index = NOTE_NAMES.indexOf(FLATS[name] ?? name);
  if (index < 0) throw new Error(`無法辨識的音名：${name}`);
  return index;
};

export const parseChord = (text: string): Chord => {
  const match = /^([A-G][b#]?)(.*)$/.exec(text);
  const intervals = match ? QUALITIES[match[2]] : undefined;
  if (!match || !intervals) throw new Error(`無法辨識的和弦：${text}`);
  return { root: pitchClass(match[1]), intervals };
};

export const parseChords = (section: Section): Chord[] => section.chords.trim().split(/\s+/).map(parseChord);

/** 每小節一個陣列。小節長度不是 16 格時拋出錯誤，避免旋律與伴奏錯位。 */
export const parseLead = (lead: string): MelodyNote[][] =>
  lead.split('|').map((bar, barIndex) => {
    let step = 0;
    const notes: MelodyNote[] = [];
    for (const token of bar.trim().split(/\s+/)) {
      const [name, lengthText] = token.split(':');
      const length = Number(lengthText);
      if (!(length > 0)) throw new Error(`第 ${barIndex + 1} 小節的長度錯誤：${token}`);
      if (name !== '.') {
        const match = /^([A-G][b#]?)(\d)$/.exec(name);
        if (!match) throw new Error(`無法辨識的音符：${token}`);
        notes.push({ step, length, midi: pitchClass(match[1]) + (Number(match[2]) + 1) * 12 });
      }
      step += length;
    }
    if (step !== STEPS_PER_BAR) throw new Error(`第 ${barIndex + 1} 小節總長為 ${step}，應為 ${STEPS_PER_BAR}`);
    return notes;
  });

export const midiToFrequency = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** 把和弦音排在指定音域附近，減少大跳。 */
export const voiceChord = (chord: Chord, low: number): number[] =>
  chord.intervals
    .map((interval) => {
      const pc = (chord.root + interval) % 12;
      return low + ((pc - (low % 12) + 12) % 12);
    })
    .sort((a, b) => a - b);
