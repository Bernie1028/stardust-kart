export type LeadVoice = 'marimba' | 'brass' | 'bell' | 'saw' | 'epiano';
export type SongId = 'menu' | 'coral' | 'canyon' | 'aurora' | 'neon' | 'results';

/**
 * 一個 8 小節樂段。
 * chords：每小節一個和弦，以空白分隔。
 * lead：每小節以 | 分隔，音符寫成「音名:長度」，長度單位為十六分音符，「.」為休止。
 */
export interface Section {
  readonly chords: string;
  readonly lead: string;
}

/** 16 格節奏型；x 為重音、o 為弱音、. 為休止。 */
export interface DrumPattern {
  readonly kick: string;
  readonly snare: string;
  readonly hat: string;
}

export interface Song {
  readonly bpm: number;
  /** 0 為平均律動，0.3 左右為搖擺。 */
  readonly swing: number;
  readonly lead: LeadVoice;
  /** 第二次演奏時疊上高八度或和聲。 */
  readonly harmony: boolean;
  /** 1 根音、5 五度、8 高八度、3 三度。 */
  readonly bass: string;
  readonly comp: { readonly pattern: string; readonly voice: 'stab' | 'pad' | 'pluck' };
  /** 數字為和弦內音的索引；空字串代表沒有琶音。 */
  readonly arp: string;
  readonly drums: DrumPattern;
  readonly sections: Readonly<Record<string, Section>>;
  /** 演奏順序；加上 - 前綴代表不演奏主旋律（留白段落）。 */
  readonly order: readonly string[];
}
