import type { GrandPrixDef, TrackDef } from '../types';
import { AURORA_PEAK } from './auroraPeak';
import { CLOCKWORK_FACTORY } from './clockworkFactory';
import { CORAL_BAY } from './coralBay';
import { EMBER_CANYON } from './emberCanyon';
import { mirrorOf } from './mirror';
import { NEON_SKYWAY } from './neonSkyway';
import { STAR_RING } from './starRing';
import { SUNKEN_TEMPLE } from './sunkenTemple';
import { WINDMILL_ORCHARD } from './windmillOrchard';

/** 新增賽道：建立一個 TrackDef 檔案並加到某個盃賽。順序即比賽順序；改變順序或賽道會使該盃賽未完成的進度失效。 */
export const GRAND_PRIX: readonly [GrandPrixDef, ...GrandPrixDef[]] = [
  { id: 'stardust', name: '星塵盃', tracks: [CORAL_BAY, EMBER_CANYON, AURORA_PEAK, NEON_SKYWAY] },
  { id: 'wonder', name: '奇境盃', tracks: [WINDMILL_ORCHARD, SUNKEN_TEMPLE, CLOCKWORK_FACTORY, STAR_RING] },
];

export const TRACKS: readonly TrackDef[] = GRAND_PRIX.flatMap(({ tracks }) => tracks);

/** 左右相反的版本，順序與 TRACKS 相同。 */
export const MIRROR_TRACKS: readonly TrackDef[] = TRACKS.map(mirrorOf);

export const ALL_TRACKS: readonly TrackDef[] = [...TRACKS, ...MIRROR_TRACKS];

export const trackById = (id: string): TrackDef => {
  const found = ALL_TRACKS.find((t) => t.id === id);
  if (!found) throw new Error(`找不到賽道：${id}`);
  return found;
};
