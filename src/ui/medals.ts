import { formatLimit, MEDAL_NAMES, medalFor, nextMedal } from '../app/medals';
import { CUPS } from '../data/difficulty';
import { MEDAL_TIMES } from '../data/medals';
import type { CupId } from '../data/types';
import { formatTime, h } from './dom';

export const medalBadge = (medal: CupId, isWon = true): HTMLElement =>
  h('i', { class: `medal is-${medal}${isWon ? '' : ' is-empty'}`, attrs: { role: 'img', 'aria-label': `${MEDAL_NAMES[medal]}${isWon ? '' : '，尚未獲得'}` } }, MEDAL_NAMES[medal][0]);

/** 開場畫面的獎牌門檻；拿到的獎牌及以下的都會點亮。 */
export const medalRow = (trackId: string, best: number | undefined): HTMLElement => {
  const earned = medalFor(trackId, best);
  const isWon = (medal: CupId): boolean => earned !== null && CUPS.indexOf(medal) >= CUPS.indexOf(earned);
  return h('span', { class: 'medal-row' }, ...CUPS.map((medal) => h('span', {}, medalBadge(medal, isWon(medal)), formatLimit(MEDAL_TIMES[trackId][medal]))));
};

/** 選賽道卡片上的最佳時間，以及下一面要拿的獎牌。 */
export const medalGoal = (trackId: string, best: number | undefined): HTMLElement => {
  const earned = medalFor(trackId, best);
  const next = nextMedal(trackId, best);
  return h('span', { class: 'medal-goal' },
    best !== undefined && h('b', {}, earned && medalBadge(earned), formatTime(best)),
    next && h('span', {}, medalBadge(next, false), formatLimit(MEDAL_TIMES[trackId][next])));
};
