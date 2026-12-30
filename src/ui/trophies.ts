import { cupFor } from '../app/goals';
import type { SaveState } from '../app/SaveData';
import { DIFFICULTIES, GP_STARS } from '../data/difficulty';
import type { CupId, DifficultyId } from '../data/types';
import type { IconSet } from '../render/IconStudio';
import { h, icon } from './dom';

const CUP_NAMES: Readonly<Record<CupId, string>> = { gold: '金盃', silver: '銀盃', bronze: '銅盃' };

type Records = Pick<SaveState, 'trophies' | 'stars'>;

export const starRow = (stars: number): HTMLElement =>
  h('span', { class: 'star-row', attrs: { role: 'img', 'aria-label': `${stars} 顆星，共 ${GP_STARS.length} 顆` } },
    ...GP_STARS.map((_, i) => h('i', { class: i < stars ? 'is-won' : '', style: `--delay:${300 + i * 260}ms` }, '★')));

/** 還沒拿到獎盃時以剪影表示。 */
export const cupImage = (icons: IconSet, rank: number | undefined): HTMLElement => {
  const cup = cupFor(rank);
  return icon(icons.cups[cup ?? 'gold'], cup ? 'cup' : 'cup is-empty', cup ? CUP_NAMES[cup] : '尚未獲得獎盃');
};

export const trophyShelf = (icons: IconSet, { trophies, stars }: Records, goal: string): HTMLElement =>
  h('aside', { class: 'trophy-shelf', attrs: { 'aria-label': '大獎賽獎盃' } },
    h('div', { class: 'trophy-row' }, ...DIFFICULTIES.map(({ id, name }) =>
      h('div', { class: 'trophy' }, cupImage(icons, trophies[id]), h('b', {}, name), starRow(stars[id] ?? 0)))),
    h('p', {}, goal));

/** 選賽道畫面中，單一難度的最佳成績與星星門檻。 */
export const cupRecord = (icons: IconSet, { trophies, stars }: Records, difficulty: DifficultyId): HTMLElement => {
  const rank = trophies[difficulty];
  return h('div', { class: 'cup-record' }, cupImage(icons, rank), h('div', {},
    h('p', {}, rank === undefined ? '此難度尚無成績' : `此難度最佳：第 ${rank} 名`, ' ', starRow(stars[difficulty] ?? 0)),
    h('p', { class: 'cup-rule' }, `總積分 ${GP_STARS.join('／')} 分可得 1／2／3 顆星`)));
};
