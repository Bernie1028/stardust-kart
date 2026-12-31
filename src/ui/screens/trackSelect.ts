import type { GhostChoice } from '../../app/medals';
import type { SaveState } from '../../app/SaveData';
import { resultKey } from '../../app/gpRules';
import { DIFFICULTIES } from '../../data/difficulty';
import { GRAND_PRIX, MIRROR_TRACKS, TRACKS } from '../../data/tracks';
import type { DifficultyId, GrandPrixDef, TrackDef } from '../../data/types';
import type { IconSet } from '../../render/IconStudio';
import { Track } from '../../sim/track/Track';
import { button, h, screenHead } from '../dom';
import { medalGoal } from '../medals';
import { drawTrackMap } from '../minimap';
import { cupImage, starGoal } from '../trophies';
import type { Screen } from '../UiManager';
import { MENU_HINTS, type ModeId } from './menus';

interface TrackOptions {
  readonly icons: IconSet;
  /** 開始新的大獎賽會取代未完成的進度。 */
  readonly hasProgress: boolean;
  readonly mode: ModeId;
  readonly save: SaveState;
  readonly bestTime: (track: TrackDef) => number | undefined;
  /** 是否列出鏡像賽道；null 為尚未解鎖，不顯示開關。 */
  readonly mirror: boolean | null;
  readonly onMirror: (on: boolean) => void;
  readonly ghost: GhostChoice;
  readonly onGhost: (choice: GhostChoice) => void;
  readonly onDifficulty: (id: DifficultyId) => void;
  /** 目前列出的盃賽。 */
  readonly cup: GrandPrixDef;
  readonly onCup: (cup: GrandPrixDef) => void;
  readonly onPick: (track: TrackDef) => void;
  readonly onStartGrandPrix: () => void;
  readonly onBack: () => void;
}

interface Option<T> {
  readonly value: T;
  readonly name: string;
}

interface Segments<T> {
  readonly root: HTMLElement;
  readonly buttons: ReadonlyMap<T, HTMLButtonElement>;
}

/** 一排互斥的選項。 */
const segments = <T>(label: string, options: readonly Option<T>[], selected: T, onChange: (value: T) => void): Segments<T> => {
  const choose = (value: T): void => {
    mark(value);
    onChange(value);
  };
  const buttons = new Map(options.map(({ value, name }) => [value, button(name, () => choose(value), 'seg')]));
  const mark = (current: T): void => buttons.forEach((element, value) => {
    element.classList.toggle('is-on', value === current);
    element.setAttribute('aria-pressed', String(value === current));
  });
  mark(selected);
  return { root: h('div', { class: 'segments', attrs: { role: 'group', 'aria-label': label } }, ...buttons.values()), buttons };
};

const mirrorSwitch = (initial: boolean, onChange: (on: boolean) => void): HTMLElement => {
  let on = initial;
  const mark = (): void => {
    toggle.classList.toggle('is-on', on);
    toggle.setAttribute('aria-pressed', String(on));
  };
  const toggle = button('鏡像', () => {
    on = !on;
    mark();
    onChange(on);
  }, 'seg');
  mark();
  return h('div', { class: 'segments' }, toggle);
};

const CUPS: readonly Option<GrandPrixDef>[] = GRAND_PRIX.map((cup) => ({ value: cup, name: cup.name }));
const LEVELS: readonly Option<DifficultyId>[] = DIFFICULTIES.map(({ id, name }) => ({ value: id, name }));
const GHOSTS: readonly Option<GhostChoice>[] = [{ value: 'own', name: '追自己' }, { value: 'demo', name: '追示範車' }];

const GHOST_HINTS: Readonly<Record<GhostChoice, string>> = {
  own: '還沒有紀錄的賽道，會改追示範車',
  demo: '剛好在下一面獎牌的時間抵達，跟上它就能拿牌',
};
const MIRROR_HINTS = { on: '路線左右相反，紀錄分開計算', off: '原本的路線' };
const HEADINGS: Readonly<Record<ModeId, string>> = { grandPrix: '大獎賽', single: '單場競速', timeTrial: '計時挑戰' };
const MAX_LEVEL = 4;

const hintOf = (difficulty: DifficultyId): string => DIFFICULTIES.find(({ id }) => id === difficulty)!.hint;

/** 平常不佔注意力，切換選項時才說明。 */
const optionHint = (): HTMLElement => h('p', { class: 'option-hint', attrs: { 'aria-live': 'polite' } });

const cardStyle = ({ theme }: TrackDef): string => `--sky-a:${theme.skyTop};--sky-b:${theme.skyHorizon};--ground:${theme.ground}`;

const trackMap = (def: TrackDef): HTMLElement => {
  const canvas = h('canvas', { class: 'track-map' });
  drawTrackMap(canvas, new Track(def), 300, 11, '#ffffff', 'rgba(10,12,30,0.55)');
  return canvas;
};

/** 以圓點表示，避免與大獎賽的星星混淆。 */
const levelDots = ({ stars }: TrackDef): HTMLElement =>
  h('span', { class: 'level', attrs: { role: 'img', 'aria-label': `難度 ${stars}，最高 ${MAX_LEVEL}` } }, '●'.repeat(stars) + '○'.repeat(MAX_LEVEL - stars));

/** 單場競速與計時挑戰：點選卡片就開始。 */
const trackCards = ({ mode, bestTime, onPick }: TrackOptions, tracks: readonly TrackDef[]): HTMLElement => h('div', { class: 'track-grid' }, ...tracks.map((def, i) => {
  const detail = mode === 'timeTrial' ? medalGoal(def.id, bestTime(def)) : levelDots(def);
  const card = button(h('span', { class: 'track-body' }, trackMap(def), h('strong', {}, def.name), detail), () => onPick(def), 'track-card', i === 0 ? { autofocus: '' } : {});
  card.style.cssText = cardStyle(def);
  return card;
}));

/** 大獎賽的賽程，只供觀看。 */
const courseStrip = ({ tracks }: GrandPrixDef): HTMLElement =>
  h('ol', { class: 'course' }, ...tracks.map((def, i) => h('li', { style: cardStyle(def) }, trackMap(def), h('strong', {}, h('i', {}, String(i + 1)), def.name))));

/** 大獎賽：選盃賽與難度後開始。各難度的獎盃直接放在按鈕上。 */
const grandPrixScreen = ({ icons, hasProgress, save, cup: initialCup, onCup, onDifficulty, onStartGrandPrix, onBack }: TrackOptions): Screen => {
  let cup = initialCup;
  let { difficulty } = save;
  const course = h('div', { class: 'track-list' });
  const stars = h('div');
  const hint = optionHint();
  const levels = segments('難度', LEVELS, difficulty, (next) => {
    difficulty = next;
    hint.textContent = hintOf(next);
    showStars();
    onDifficulty(next);
  });
  const showStars = (): void => stars.replaceChildren(starGoal(save.stars[resultKey(cup.id, difficulty)] ?? 0));
  const showCup = (): void => {
    course.replaceChildren(courseStrip(cup));
    // 只更換內容，保留按鈕本身與目前的焦點
    for (const { value, name } of LEVELS) levels.buttons.get(value)!.replaceChildren(cupImage(icons, save.trophies[resultKey(cup.id, value)]), name);
    showStars();
  };
  showCup();
  const cups = segments('盃賽', CUPS, cup, (next) => {
    cup = next;
    showCup();
    onCup(next);
  });
  return {
    root: h('section', { class: 'screen track-screen gp-screen' },
      screenHead(HEADINGS.grandPrix, onBack, cups.root),
      course,
      h('div', { class: 'gp-start' }, levels.root, h('div', { class: 'gp-goal' }, stars, hint),
        h('div', { class: 'gp-go' }, hasProgress && h('p', {}, '會取代未完成的大獎賽'), button('開始大獎賽', onStartGrandPrix, 'btn is-primary', { autofocus: '' }))),
      MENU_HINTS()),
    onBack,
  };
};

/** 單場競速與計時挑戰：選一條賽道。 */
const pickScreen = (options: TrackOptions): Screen => {
  const { mode, save, ghost, mirror, onGhost, onDifficulty, onCup, onMirror, onBack } = options;
  let { cup } = options;
  let mirrored = mirror === true;
  const cards = h('div', { class: 'track-list' });
  const hint = optionHint();
  const showCards = (): void => cards.replaceChildren(trackCards(options, mirrored ? cup.tracks.map((def) => MIRROR_TRACKS[TRACKS.indexOf(def)]) : cup.tracks));
  showCards();
  const cups = segments('盃賽', CUPS, cup, (next) => {
    cup = next;
    showCards();
    onCup(next);
  });
  const choices = mode === 'timeTrial'
    ? segments('對手', GHOSTS, ghost, (next) => {
      hint.textContent = GHOST_HINTS[next];
      onGhost(next);
    })
    : segments('難度', LEVELS, save.difficulty, (next) => {
      hint.textContent = hintOf(next);
      onDifficulty(next);
    });
  const toggleMirror = (on: boolean): void => {
    mirrored = on;
    hint.textContent = on ? MIRROR_HINTS.on : MIRROR_HINTS.off;
    showCards();
    onMirror(on);
  };
  return {
    root: h('section', { class: 'screen track-screen' },
      screenHead(HEADINGS[mode], onBack, cups.root,
        h('div', { class: 'head-choices' }, h('div', { class: 'head-options' }, choices.root, mirror !== null && mirrorSwitch(mirrored, toggleMirror)), hint)),
      cards,
      MENU_HINTS()),
    onBack,
  };
};

export const trackScreen = (options: TrackOptions): Screen => (options.mode === 'grandPrix' ? grandPrixScreen(options) : pickScreen(options));
