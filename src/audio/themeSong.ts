import type { ThemeId } from '../data/types';
import type { SongId } from './music/types';

/** 各主題的配樂。奇境盃的主題在專屬音樂完成前，先借用節奏相近的曲子。 */
export const THEME_SONG: Readonly<Record<ThemeId, SongId>> = {
  coral: 'coral', canyon: 'canyon', aurora: 'aurora', neon: 'neon',
  meadow: 'coral', abyss: 'aurora', clockwork: 'canyon', orbit: 'neon',
};
