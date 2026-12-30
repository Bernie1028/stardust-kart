import { parseChords } from './music/theory';
import { SONGS } from './music/songs';
import type { SongId } from './music/types';
import type { SfxId } from './sfx/library';

const PODIUM = 3;

/** 短樂句以 C 大調撰寫；回傳配合該曲主音需移動的半音數（-6 到 5）。 */
export const tonicOffset = (song: SongId): number => {
  const { root } = parseChords(SONGS[song].sections.a)[0];
  return root > 5 ? root - 12 : root;
};

export const finishSound = (rank: number): SfxId => (rank === 1 ? 'finishWin' : rank <= PODIUM ? 'finishGood' : 'finishPoor');
