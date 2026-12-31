import { compileSong, notesAt, stepSeconds, type CompiledBar } from './arrangement';
import { playCrash, playHat, playKick, playNote, playSnare, type InstrumentRack } from './instruments';
import type { NoteBank } from './NoteBank';
import { STEPS_PER_BAR } from './theory';
import type { Song } from './types';

const LEVEL = { kick: 0.62, snare: 0.32, hat: 0.1 } as const;

/** 逐格排程樂曲。不持有計時器，由呼叫端決定要排到哪個時間點。 */
export class Sequencer {
  /** 最後一圈會提高速度。 */
  tempoScale = 1;
  private readonly bars: readonly CompiledBar[];
  private step = 0;
  private nextTime: number;

  constructor(private readonly rack: InstrumentRack, private readonly song: Song, startTime: number, private readonly bank: NoteBank | null = null) {
    this.bars = compileSong(song);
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
    return stepSeconds(this.song) / this.tempoScale;
  }

  private playStep(step: number, time: number): void {
    const bar = this.bars[Math.floor(step / STEPS_PER_BAR)];
    const i = step % STEPS_PER_BAR;
    this.playDrums(bar, i, time);
    for (const note of notesAt(this.song, bar, i)) if (!this.bank?.play(this.rack, note, time)) playNote(this.rack, note, time);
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
}
