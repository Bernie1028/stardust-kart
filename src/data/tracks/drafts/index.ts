import type { TrackDef } from '../../types';
import { CLOCKWORK_FACTORY } from './clockworkFactory';
import { STAR_RING } from './starRing';
import { SUNKEN_TEMPLE } from './sunkenTemple';
import { WINDMILL_ORCHARD } from './windmillOrchard';

/** 第二個大獎賽的草稿，只在開發模式以 ?drafts=1 試跑；完成後再移入 TRACKS。 */
export const DRAFT_TRACKS: readonly TrackDef[] = [WINDMILL_ORCHARD, SUNKEN_TEMPLE, CLOCKWORK_FACTORY, STAR_RING];
