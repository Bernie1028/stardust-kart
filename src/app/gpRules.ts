import { CHARACTERS } from '../data/characters';
import { DIFFICULTIES, GP_POINTS } from '../data/difficulty';
import { GRAND_PRIX } from '../data/tracks';
import type { DifficultyId, GrandPrixDef } from '../data/types';
import { GrandPrix, type GpRules, type GpSnapshot } from '../sim/race/GrandPrix';

/** 盃賽目前的賽程、車手與積分；存檔的進度與此不符就無法接續。 */
export const rulesOf = ({ tracks }: GrandPrixDef): GpRules => ({ trackIds: tracks.map((t) => t.id), field: CHARACTERS, pointTable: GP_POINTS });

const findGrandPrix = (trackIds: readonly string[]): GrandPrixDef | undefined =>
  GRAND_PRIX.find(({ tracks }) => tracks.length === trackIds.length && tracks.every((track, i) => track.id === trackIds[i]));

/** 由賽程判斷是哪一個盃賽，因此進度不必另外記錄盃賽編號。 */
export const grandPrixOf = ({ trackIds }: Pick<GrandPrix, 'trackIds'>): GrandPrixDef => {
  const found = findGrandPrix(trackIds);
  if (!found) throw new Error(`沒有這個賽程的盃賽：${trackIds.join()}`);
  return found;
};

/** 接續存檔中的進度；賽程或車手已改版而無法接續時回傳 null。 */
export const restoreGrandPrix = (saved: GpSnapshot): GrandPrix | null => {
  const definition = findGrandPrix(saved.trackIds);
  return definition ? GrandPrix.restore(saved, rulesOf(definition)) : null;
};

/** 獎盃與星星在存檔中的鍵。第一個盃賽只用難度，沿用只有一個盃賽時的存檔。 */
export const resultKey = (grandPrixId: string, difficulty: DifficultyId): string =>
  (grandPrixId === GRAND_PRIX[0].id ? difficulty : `${grandPrixId}/${difficulty}`);

export const RESULT_KEYS: readonly string[] = GRAND_PRIX.flatMap(({ id }) => DIFFICULTIES.map((d) => resultKey(id, d.id)));
