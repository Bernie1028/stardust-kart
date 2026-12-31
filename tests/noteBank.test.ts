import { describe, expect, test, vi } from 'vitest';
import { compileSong, notesAt, songNotes } from '../src/audio/music/arrangement';
import { NoteBank } from '../src/audio/music/NoteBank';
import { noteKey, type InstrumentRack, type Note } from '../src/audio/music/instruments';
import { SONGS } from '../src/audio/music/songs';
import { STEPS_PER_BAR } from '../src/audio/music/theory';

describe.each(Object.entries(SONGS))('配樂 %s 的預先合成', (_id, song) => {
  test('整首循環用到的每個音符都在清單中，且不重複', () => {
    const keys = songNotes(song).map(noteKey);
    expect(new Set(keys).size).toBe(keys.length);
    const known = new Set(keys);
    const bars = compileSong(song);
    for (const bar of bars) {
      for (let i = 0; i < STEPS_PER_BAR; i++) for (const note of notesAt(song, bar, i)) expect(known.has(noteKey(note))).toBe(true);
    }
  });

  test('預先合成的片段占用記憶體不超過 16 MB', () => {
    const { seconds } = new NoteBank(48000, null as never, song, vi.fn());
    expect(seconds * 48000 * Float32Array.BYTES_PER_ELEMENT).toBeLessThan(16 * 1024 * 1024);
  });
});

test('音色與音高相同、只有音量不同時共用同一份', () => {
  const note: Note = { voice: 'brass', midis: [64], duration: 0.2, gain: 0.2 };
  expect(noteKey({ ...note, gain: 0.1 })).toBe(noteKey(note));
  // 電鋼琴的音色會隨力度改變
  expect(noteKey({ ...note, voice: 'epiano', gain: 0.1 })).not.toBe(noteKey({ ...note, voice: 'epiano' }));
});

test('還沒算好或計算失敗時回報無法播放，由呼叫端改用即時合成', async () => {
  const render = vi.fn(() => Promise.reject(new Error('記憶體不足')));
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const bank = new NoteBank(48000, null as never, SONGS.canyon, render);
  const [note] = songNotes(SONGS.canyon);
  expect(bank.play(null as unknown as InstrumentRack, note, 0)).toBe(false);
  await bank.prepare();
  expect(bank.play(null as unknown as InstrumentRack, note, 0)).toBe(false);
  expect(render).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledTimes(1);
  warn.mockRestore();
});
