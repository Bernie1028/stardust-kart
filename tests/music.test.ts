import { describe, expect, test } from 'vitest';
import { SONGS } from '../src/audio/music/songs';
import { parseChord, parseChords, parseLead } from '../src/audio/music/theory';

describe.each(Object.entries(SONGS))('配樂 %s', (_id, song) => {
  test('節奏型皆為 16 格，段落存在', () => {
    for (const pattern of [song.bass, song.comp.pattern, song.drums.kick, song.drums.snare, song.drums.hat]) expect(pattern).toHaveLength(16);
    if (song.arp) expect(song.arp).toHaveLength(16);
    for (const id of song.order) expect(song.sections[id.replace('-', '')]).toBeDefined();
  });

  test('旋律小節數與和弦一致，強拍以和弦內音為主', () => {
    for (const section of Object.values(song.sections)) {
      const chords = parseChords(section);
      const bars = parseLead(section.lead);
      expect(bars).toHaveLength(chords.length);
      let strong = 0;
      let consonant = 0;
      bars.forEach((notes, i) => {
        const tones = chords[i].intervals.map((n) => (n + chords[i].root) % 12);
        for (const note of notes) {
          if (note.step % 8 !== 0) continue;
          strong++;
          if (tones.includes(note.midi % 12)) consonant++;
        }
      });
      expect(consonant / strong).toBeGreaterThan(0.8);
    }
  });
});

test('樂譜格式錯誤時明確回報', () => {
  expect(() => parseLead('C5:4 D5:4')).toThrow('總長');
  expect(() => parseLead('H5:16')).toThrow('音符');
  expect(() => parseChord('Xm')).toThrow('和弦');
});
