import { songNotes } from './arrangement';
import { noteKey, noteSeconds, playNote, SEND_LEVEL, type InstrumentRack, type Note } from './instruments';
import type { Song } from './types';

/** 每批合成的音符數；分批可以避免一次建立過多節點，也能先用已完成的部分。 */
const BATCH = 12;

interface Sprite {
  readonly buffer: AudioBuffer;
  readonly offset: number;
  readonly length: number;
  /** 合成時的音量。 */
  readonly gain: number;
}

type Render = (seconds: number, schedule: (rack: InstrumentRack) => void) => Promise<AudioBuffer>;

/** 以離線音訊合成單聲道片段；殘響由播放端另外加上。 */
export const renderOffline = (sampleRate: number, noise: AudioBuffer): Render => (seconds, schedule) => {
  const context = new OfflineAudioContext(1, Math.ceil(seconds * sampleRate), sampleRate);
  schedule({ context, output: context.destination, send: context.createGain(), noise });
  return context.startRendering();
};

/**
 * 一首樂曲的音符庫：把用到的每種音符先合成一次，之後直接播放錄好的片段。
 * 即時合成每個音符需要十多個節點，手機來不及計算時所有聲音會一起中斷。
 */
export class NoteBank {
  private readonly notes: readonly Note[];
  private readonly sprites = new Map<string, Sprite>();
  private preparing: Promise<void> | null = null;

  constructor(sampleRate: number, noise: AudioBuffer, song: Song, private readonly render: Render = renderOffline(sampleRate, noise)) {
    this.notes = songNotes(song);
  }

  /** 需要合成的總長度（秒）。 */
  get seconds(): number {
    return this.notes.reduce((sum, note) => sum + noteSeconds(note), 0);
  }

  /** 開始合成；重複呼叫無害。失敗時仍可即時合成，因此只記錄不拋錯。 */
  prepare(): Promise<void> {
    this.preparing ??= this.renderAll().catch((error: unknown) => console.warn('配樂無法預先合成，改為即時合成', error));
    return this.preparing;
  }

  /** 播放錄好的片段；還沒準備好時回傳 false。 */
  play(rack: InstrumentRack, note: Note, time: number): boolean {
    const sprite = this.sprites.get(noteKey(note));
    if (!sprite) return false;
    const source = rack.context.createBufferSource();
    source.buffer = sprite.buffer;
    const level = rack.context.createGain();
    level.gain.value = note.gain / sprite.gain;
    source.connect(level).connect(rack.output);
    if (SEND_LEVEL[note.voice] > 0) {
      const send = rack.context.createGain();
      send.gain.value = SEND_LEVEL[note.voice];
      level.connect(send).connect(rack.send);
    }
    source.start(time, sprite.offset, sprite.length);
    return true;
  }

  private async renderAll(): Promise<void> {
    for (let i = 0; i < this.notes.length; i += BATCH) await this.renderBatch(this.notes.slice(i, i + BATCH));
  }

  private async renderBatch(notes: readonly Note[]): Promise<void> {
    let end = 0;
    const slots = notes.map((note) => {
      const offset = end;
      const length = noteSeconds(note);
      end += length;
      return { note, offset, length };
    });
    const buffer = await this.render(end, (rack) => slots.forEach(({ note, offset }) => playNote(rack, note, offset)));
    for (const { note, offset, length } of slots) this.sprites.set(noteKey(note), { buffer, offset, length, gain: note.gain });
  }
}
