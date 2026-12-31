import { CHARACTERS } from '../../data/characters';
import type { CharacterDef } from '../../data/types';
import type { IconSet } from '../../render/IconStudio';
import { nextGoal } from '../../app/goals';
import { grandPrixOf } from '../../app/gpRules';
import type { SaveState } from '../../app/SaveData';
import type { GrandPrix } from '../../sim/race/GrandPrix';
import { button, h, icon, screenHead } from '../dom';
import type { Screen } from '../UiManager';

export type ModeId = 'grandPrix' | 'single' | 'timeTrial';

const hints = (...pairs: (readonly [string, string])[]): HTMLElement =>
  h('footer', { class: 'hints' }, ...pairs.map(([key, label]) => h('span', {}, h('kbd', {}, key), label)));

export const MENU_HINTS = hints.bind(null, ['↑↓←→', '選擇'], ['Enter', '確定'], ['Esc', '返回']);

interface TitleOptions {
  readonly save: SaveState;
  /** 可接續的大獎賽。 */
  readonly resumable: GrandPrix | null;
  readonly onResume: () => void;
  readonly onMode: (mode: ModeId) => void;
  readonly onHelp: () => void;
  readonly onSettings: () => void;
}

const resumeNote = (gp: GrandPrix): string =>
  `${grandPrixOf(gp).name}・第 ${gp.raceIndex + 1} 戰・目前第 ${gp.playerRank} 名`;

export const titleScreen = ({ save, resumable, onResume, onMode, onHelp, onSettings }: TitleOptions): Screen => {
  const entry = (label: string, note: string | null, onClick: () => void, primary = false): HTMLElement =>
    button(h('span', {}, h('strong', {}, label), note && h('small', {}, note)), onClick, `menu-item${primary ? ' is-primary' : ''}`);
  return {
    root: h('section', { class: `screen title-screen${resumable ? ' has-progress' : ''}` },
      h('h1', { class: 'logo', attrs: { 'aria-label': 'Stardust Kart 星塵卡丁' } }, h('span', {}, 'STARDUST'), h('span', {}, 'KART'), h('em', {}, '星塵卡丁')),
      h('nav', { class: 'menu-list' },
        resumable && entry('繼續大獎賽', resumeNote(resumable), onResume, true),
        entry(resumable ? '新的大獎賽' : '大獎賽', nextGoal(save), () => onMode('grandPrix'), !resumable),
        entry('單場競速', null, () => onMode('single')),
        entry('計時挑戰', null, () => onMode('timeTrial')),
        h('div', { class: 'menu-row' }, button('操作說明', onHelp, 'btn'), button('設定', onSettings, 'btn'))),
      hints(['↑↓←→', '選擇'], ['Enter', '確定'])),
  };
};

interface CharacterOptions {
  readonly icons: IconSet;
  readonly selected: string;
  readonly isTouch: () => boolean;
  readonly onPreview: (character: CharacterDef) => void;
  readonly onPick: (character: CharacterDef) => void;
  readonly onBack: () => void;
}

const STAT_LABELS = [['speed', '極速'], ['accel', '加速'], ['handling', '操控'], ['weight', '重量']] as const;

export const characterScreen = ({ icons, selected, isTouch, onPreview, onPick, onBack }: CharacterOptions): Screen => {
  const name = h('h2');
  const title = h('p');
  const bars = STAT_LABELS.map(([, label]) => ({ row: h('div', { class: 'stat' }, h('span', {}, label), h('i')) }));
  const preview = (character: CharacterDef): void => {
    name.textContent = character.name;
    title.textContent = character.title;
    STAT_LABELS.forEach(([key], i) => bars[i].row.style.setProperty('--value', String(character.stats[key] / 5)));
    onPreview(character);
  };
  let picked = CHARACTERS.find((c) => c.id === selected) ?? CHARACTERS[0];
  const pick = (character: CharacterDef): void => {
    picked = character;
    CHARACTERS.forEach((c, i) => cards[i].classList.toggle('is-picked', c === character));
    preview(character);
  };
  // 手指沒有懸停預覽：第一下先看能力值，再點一次或按確認鈕才選定
  const onCard = (character: CharacterDef): void => (isTouch() && character !== picked ? pick(character) : onPick(character));
  const cards: HTMLElement[] = CHARACTERS.map((character) => {
    const card = button(icon(icons.portraits[character.id], 'face', character.name), () => onCard(character), 'char-card', character.id === selected ? { autofocus: '' } : {});
    card.style.setProperty('--paint', character.paint);
    card.addEventListener('focus', () => preview(character));
    return card;
  });
  // 不依賴焦點事件，確保一開啟就有資料
  pick(picked);
  return {
    root: h('section', { class: 'screen char-screen' },
      screenHead('選擇車手', onBack),
      h('div', { class: 'char-info' }, name, title, h('div', { class: 'stats' }, ...bars.map((b) => b.row))),
      h('div', { class: 'char-grid' }, ...cards),
      button('選這位車手', () => onPick(picked), 'btn is-primary char-confirm touch-only'), MENU_HINTS()),
    onBack,
  };
};
