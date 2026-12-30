import { CHARACTERS } from '../../data/characters';
import { DIFFICULTIES } from '../../data/difficulty';
import { TRACKS } from '../../data/tracks';
import type { CharacterDef, DifficultyId, TrackDef } from '../../data/types';
import type { IconSet } from '../../render/IconStudio';
import type { SaveState } from '../../app/SaveData';
import { Track } from '../../sim/track/Track';
import { button, formatTime, h, icon, screenHead } from '../dom';
import { drawTrackMap } from '../minimap';
import type { Screen } from '../UiManager';

export type ModeId = 'grandPrix' | 'single' | 'timeTrial';

const hints = (...pairs: (readonly [string, string])[]): HTMLElement =>
  h('footer', { class: 'hints' }, ...pairs.map(([key, label]) => h('span', {}, h('kbd', {}, key), label)));

const MENU_HINTS = hints.bind(null, ['↑↓←→', '選擇'], ['Enter', '確定'], ['Esc', '返回']);

interface TitleOptions {
  readonly onMode: (mode: ModeId) => void;
  readonly onHelp: () => void;
  readonly onSettings: () => void;
}

export const titleScreen = ({ onMode, onHelp, onSettings }: TitleOptions): Screen => {
  const entry = (label: string, note: string, onClick: () => void, primary = false): HTMLElement =>
    button(h('span', {}, h('strong', {}, label), h('small', {}, note)), onClick, `menu-item${primary ? ' is-primary' : ''}`);
  return {
    root: h('section', { class: 'screen title-screen' },
      h('h1', { class: 'logo', attrs: { 'aria-label': 'Stardust Kart 星塵卡丁' } }, h('span', {}, 'STARDUST'), h('span', {}, 'KART'), h('em', {}, '星塵卡丁')),
      h('nav', { class: 'menu-list' },
        entry('大獎賽', '四條賽道，爭奪總積分', () => onMode('grandPrix'), true),
        entry('單場競速', '選一條賽道，與七名對手較量', () => onMode('single')),
        entry('計時挑戰', '沒有對手，挑戰自己的幽靈車', () => onMode('timeTrial')),
        h('div', { class: 'menu-row' }, button('操作說明', onHelp, 'btn'), button('設定', onSettings, 'btn'))),
      MENU_HINTS()),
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

interface TrackOptions {
  readonly mode: ModeId;
  readonly save: SaveState;
  readonly bestTime: (track: TrackDef) => number | undefined;
  readonly onDifficulty: (id: DifficultyId) => void;
  readonly onPick: (track: TrackDef) => void;
  readonly onBack: () => void;
}

const difficultyPicker = (selected: DifficultyId, onChange: (id: DifficultyId) => void): HTMLElement => {
  const note = h('p');
  const buttons = DIFFICULTIES.map((d) => button(d.name, () => choose(d.id), 'seg'));
  const choose = (id: DifficultyId): void => {
    DIFFICULTIES.forEach((d, i) => buttons[i].classList.toggle('is-on', d.id === id));
    note.textContent = DIFFICULTIES.find((d) => d.id === id)!.hint;
    onChange(id);
  };
  choose(selected);
  return h('div', { class: 'difficulty' }, h('div', { class: 'segments' }, ...buttons), note);
};

export const trackScreen = ({ mode, save, bestTime, onDifficulty, onPick, onBack }: TrackOptions): Screen => {
  const grandPrix = mode === 'grandPrix';
  const cards = TRACKS.map((def, i) => {
    const canvas = h('canvas', { class: 'track-map' });
    drawTrackMap(canvas, new Track(def), 300, 11, '#ffffff', 'rgba(10,12,30,0.55)');
    const best = bestTime(def);
    const body = h('span', { class: 'track-body' }, canvas, h('strong', {}, def.name), h('small', {}, def.tagline),
      h('span', { class: 'track-meta' }, h('span', { attrs: { 'aria-label': `難度 ${def.stars}` } }, '★'.repeat(def.stars) + '☆'.repeat(4 - def.stars)), mode === 'timeTrial' && h('b', {}, best ? formatTime(best) : '尚無紀錄')));
    const style = `--sky-a:${def.theme.skyTop};--sky-b:${def.theme.skyHorizon};--ground:${def.theme.ground}`;
    if (grandPrix) return h('div', { class: 'track-card', style }, h('span', { class: 'track-order' }, `第 ${i + 1} 戰`), body);
    const card = button(body, () => onPick(def), 'track-card', i === 0 ? { autofocus: '' } : {});
    card.style.cssText = style;
    return card;
  });
  const trophy = h('p');
  const showTrophy = (difficulty: DifficultyId): void => {
    const rank = save.trophies[difficulty];
    trophy.textContent = rank === undefined ? '' : `此難度最佳成績：第 ${rank} 名`;
  };
  showTrophy(save.difficulty);
  const chooseDifficulty = (difficulty: DifficultyId): void => {
    showTrophy(difficulty);
    onDifficulty(difficulty);
  };
  return {
    root: h('section', { class: 'screen track-screen' },
      screenHead(grandPrix ? '星塵盃' : mode === 'timeTrial' ? '計時挑戰' : '選擇賽道', onBack,
        mode !== 'timeTrial' && difficultyPicker(save.difficulty, chooseDifficulty)),
      h('div', { class: 'track-grid' }, ...cards),
      grandPrix && h('div', { class: 'gp-start' }, trophy, button('開始大獎賽', () => onPick(TRACKS[0]), 'btn is-primary', { autofocus: '' })),
      MENU_HINTS()),
    onBack,
  };
};
