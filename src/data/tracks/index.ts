import type { TrackDef } from '../types';
import { AURORA_PEAK } from './auroraPeak';
import { CORAL_BAY } from './coralBay';
import { EMBER_CANYON } from './emberCanyon';
import { NEON_SKYWAY } from './neonSkyway';

/** 新增賽道：建立一個 TrackDef 檔案並加到這裡。順序即大獎賽順序。 */
export const TRACKS: readonly TrackDef[] = [CORAL_BAY, EMBER_CANYON, AURORA_PEAK, NEON_SKYWAY];

export const trackById = (id: string): TrackDef => {
  const found = TRACKS.find((t) => t.id === id);
  if (!found) throw new Error(`找不到賽道：${id}`);
  return found;
};
