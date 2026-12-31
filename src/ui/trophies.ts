import { cupFor, nextStarAt } from '../app/goals';
import { GP_STARS } from '../data/difficulty';
import type { CupId } from '../data/types';
import type { IconSet } from '../render/IconStudio';
import { h, icon } from './dom';

const CUP_NAMES: Readonly<Record<CupId, string>> = { gold: '金盃', silver: '銀盃', bronze: '銅盃' };

export const starRow = (stars: number): HTMLElement =>
  h('span', { class: 'star-row', attrs: { role: 'img', 'aria-label': `${stars} 顆星，共 ${GP_STARS.length} 顆` } },
    ...GP_STARS.map((_, i) => h('i', { class: i < stars ? 'is-won' : '', style: `--delay:${300 + i * 260}ms` }, '★')));

/** 還沒拿到獎盃時以剪影表示。 */
export const cupImage = (icons: IconSet, rank: number | undefined): HTMLElement => {
  const cup = cupFor(rank);
  return icon(icons.cups[cup ?? 'gold'], cup ? 'cup' : 'cup is-empty', cup ? CUP_NAMES[cup] : '尚未獲得獎盃');
};

/** 目前盃賽與難度的星數，以及下一顆星的門檻。 */
export const starGoal = (stars: number): HTMLElement => {
  const next = nextStarAt(stars);
  return h('span', { class: 'star-goal' }, starRow(stars), next !== null && `下一顆 ${next} 分`);
};
