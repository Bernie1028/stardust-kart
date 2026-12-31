import { DRAFT_TRACKS } from '../data/tracks/drafts';
import type { TrackDef } from '../data/types';

/** 開發模式網址加上 ?drafts=1 時，單場競速改列草稿賽道；正式版不會包含這些賽道。 */
export const draftTracks = (): readonly TrackDef[] | undefined =>
  (import.meta.env.DEV && new URLSearchParams(location.search).has('drafts') ? DRAFT_TRACKS : undefined);
