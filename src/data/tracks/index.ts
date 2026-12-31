import type { TrackDef } from '../types';
import { AURORA_PEAK } from './auroraPeak';
import { CORAL_BAY } from './coralBay';
import { EMBER_CANYON } from './emberCanyon';
import { mirrorOf } from './mirror';
import { NEON_SKYWAY } from './neonSkyway';

/** 新增賽道：建立一個 TrackDef 檔案並加到這裡。順序即大獎賽順序。 */
export const TRACKS: readonly TrackDef[] = [CORAL_BAY, EMBER_CANYON, AURORA_PEAK, NEON_SKYWAY];

/** 左右相反的版本，順序與 TRACKS 相同。 */
export const MIRROR_TRACKS: readonly TrackDef[] = TRACKS.map(mirrorOf);

export const ALL_TRACKS: readonly TrackDef[] = [...TRACKS, ...MIRROR_TRACKS];

export const trackById = (id: string): TrackDef => {
  const found = ALL_TRACKS.find((t) => t.id === id);
  if (!found) throw new Error(`找不到賽道：${id}`);
  return found;
};
