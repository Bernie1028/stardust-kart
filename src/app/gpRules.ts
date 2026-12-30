import { CHARACTERS } from '../data/characters';
import { GP_POINTS } from '../data/difficulty';
import { TRACKS } from '../data/tracks';

/** 目前的大獎賽賽程、車手與積分；存檔的進度與此不符就無法接續。 */
export const GP_RULES = { trackIds: TRACKS.map((t) => t.id), field: CHARACTERS, pointTable: GP_POINTS };
