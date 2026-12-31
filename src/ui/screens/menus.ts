import type { GhostChoice } from '../../app/medals';
import { medalRow } from '../medals';
import { CHARACTERS } from '../../data/characters';
import { DIFFICULTIES } from '../../data/difficulty';
import { MIRROR_TRACKS, TRACKS, trackById } from '../../data/tracks';
import type { CharacterDef, DifficultyId, TrackDef } from '../../data/types';
import type { IconSet } from '../../render/IconStudio';
import { nextGoal } from '../../app/goals';
import type { SaveState } from '../../app/SaveData';
import type { GrandPrix } from '../../sim/race/GrandPrix';
import { Track } from '../../sim/track/Track';
import { button, formatTime, h, icon, screenHead } from '../dom';
import { drawTrackMap } from '../minimap';
import { cupRecord, trophyShelf } from '../trophies';
import type { Screen } from '../UiManager';

export type ModeId = 'grandPrix' | 'single' | 'timeTrial';

const hints = (...pairs: (readonly [string, string])[]): HTMLElement =>
  h('footer', { class: 'hints' }, ...pairs.map(([key, label]) => h('span', {}, h('kbd', {}, key), label)));

const MENU_HINTS = hints.bind(null, ['↑↓←→', '選擇'], ['Enter', '確定'], ['Esc', '返回']);

interface TitleOptions {
  readonly icons: IconSet;
  readonly save: SaveState;
  /** 可接續的大獎賽。 */
  readonly resumable: GrandPrix | null;
  readonly onResume: () => void;
  readonly onMode: (mode: ModeId) => void;
  readonly onHelp: () => void;
  readonly onSettings: () => void;
}

const resumeNote = (gp: GrandPrix): string => {
  const { name } = DIFFICULTIES.find((d) => d.id === gp.difficulty)!;
  return `${name}・${gp.player.name}・第 ${gp.raceIndex + 1} 戰 ${trackById(gp.currentTrack).name}・目前第 ${gp.playerRank} 名`;
};

export const titleScreen = ({ icons, save, resumable, onResume, onMode, onHelp, onSettings }: TitleOptions): Screen => {
  const entry = (label: string, note: string, onClick: () => void, primary = false): HTMLElement =>
    button(h('span', {}, h('strong', {}, label), h('small', {}, note)), onClick, `menu-item${primary ? ' is-primary' : ''}`);
  return {
    root: h('section', { class: `screen title-screen${resumable ? ' has-progress' : ''}` },
      h('div', { class: 'title-side' },
        h('h1', { class: 'logo', attrs: { 'aria-label': 'Stardust Kart 星塵卡丁' } }, h('span', {}, 'STARDUST'), h('span', {}, 'KART'), h('em', {}, '星塵卡丁')),
        trophyShelf(icons, save, nextGoal(save))),
      h('nav', { class: 'menu-list' },
        resumable && entry('繼續大獎賽', resumeNote(resumable), onResume, true),
        entry(resumable ? '新的大獎賽' : '大獎賽', '四條賽道，爭奪總積分', () => onMode('grandPrix'), !resumable),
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
  /** 只列出這些賽道，不提供鏡像；省略時為正式賽道。 */
  readonly tracks?: readonly TrackDef[];
  readonly icons: IconSet;
  /** 開始新的大獎賽會取代未完成的進度。 */
  readonly hasProgress: boolean;
  readonly mode: ModeId;
  readonly save: SaveState;
  readonly bestTime: (track: TrackDef) => number | undefined;
  /** 是否顯示鏡像賽道；null 為尚未解鎖。 */
  readonly mirror: boolean | null;
  readonly onMirror: (on: boolean) => void;
  readonly ghost: GhostChoice;
  readonly onGhost: (choice: GhostChoice) => void;
  readonly onDifficulty: (id: DifficultyId) => void;
  readonly onPick: (track: TrackDef) => void;
  readonly onBack: () => void;
}

interface PickerOption<T extends string> {
  readonly id: T;
  readonly name: string;
  readonly hint: string;
}

interface HeadSwitch {
  readonly label: string;
  /** null 為尚未解鎖，按下時只說明解鎖條件。 */
  readonly on: boolean | null;
  readonly hints: { readonly on: string; readonly off: string; readonly locked: string };
  readonly onChange: (on: boolean) => void;
}

/** 選項列旁的獨立開關；按下後用 say 顯示說明。 */
const headSwitch = ({ label, on: initial, hints: text, onChange }: HeadSwitch, say: (hint: string) => void): HTMLElement => {
  let on = initial;
  const toggle = button(on === null ? `${label} 🔒` : label, () => {
    if (on === null) return say(text.locked);
    on = !on;
    mark();
    say(on ? text.on : text.off);
    onChange(on);
  }, `seg${on === null ? ' is-locked' : ''}`);
  if (on === null) {
    toggle.setAttribute('aria-label', `${label}，尚未解鎖：${text.locked}`);
    toggle.title = text.locked;
  }
  const mark = (): void => {
    toggle.classList.toggle('is-on', on === true);
    if (on !== null) toggle.setAttribute('aria-pressed', String(on));
  };
  mark();
  return h('div', { class: 'segments' }, toggle);
};

/** 右上角的選項列，下方顯示目前選項的說明。 */
const headPicker = <T extends string>(options: readonly PickerOption<T>[], selected: T, onChange: (id: T) => void, extra?: HeadSwitch): HTMLElement => {
  const note = h('p', { attrs: { 'aria-live': 'polite' } });
  const buttons = options.map((option) => button(option.name, () => choose(option), 'seg'));
  const mark = ({ id, hint }: PickerOption<T>): void => {
    options.forEach((option, i) => {
      buttons[i].classList.toggle('is-on', option.id === id);
      buttons[i].setAttribute('aria-pressed', String(option.id === id));
    });
    note.textContent = hint;
  };
  const choose = (option: PickerOption<T>): void => {
    mark(option);
    onChange(option.id);
  };
  mark(options.find((option) => option.id === selected)!);
  return h('div', { class: 'difficulty' }, h('div', { class: 'head-options' }, h('div', { class: 'segments' }, ...buttons), extra && headSwitch(extra, (hint) => { note.textContent = hint; })), note);
};

const GHOST_OPTIONS: readonly PickerOption<GhostChoice>[] = [
  { id: 'own', name: '追自己的紀錄', hint: '還沒有紀錄的賽道，會改追示範車' },
  { id: 'demo', name: '追示範車', hint: '剛好在下一面獎牌的時間抵達，跟上它就能拿牌' },
];

const MIRROR_HINTS = { on: '路線左右相反，紀錄分開計算', off: '原本的路線', locked: '大獎賽任一難度奪冠後解鎖' };

export const trackScreen = ({ tracks = TRACKS, icons, hasProgress, mode, save, bestTime, mirror, onMirror, ghost, onGhost, onDifficulty, onPick, onBack }: TrackOptions): Screen => {
  const grandPrix = mode === 'grandPrix';
  const cardsOf = (tracks: readonly TrackDef[]): HTMLElement[] => tracks.map((def, i) => {
    const canvas = h('canvas', { class: 'track-map' });
    drawTrackMap(canvas, new Track(def), 300, 11, '#ffffff', 'rgba(10,12,30,0.55)');
    const best = bestTime(def);
    const body = h('span', { class: 'track-body' }, canvas, h('strong', {}, def.name), h('small', {}, def.tagline),
      h('span', { class: 'track-meta' }, h('span', { attrs: { 'aria-label': `難度 ${def.stars}` } }, '難度 ' + '★'.repeat(def.stars) + '☆'.repeat(4 - def.stars)), mode === 'timeTrial' && h('b', {}, best ? formatTime(best) : '尚無紀錄')),
      mode === 'timeTrial' && medalRow(def.id, best));
    const style = `--sky-a:${def.theme.skyTop};--sky-b:${def.theme.skyHorizon};--ground:${def.theme.ground}`;
    if (grandPrix) return h('div', { class: 'track-card', style }, h('span', { class: 'track-order' }, `第 ${i + 1} 戰`), body);
    const card = button(body, () => onPick(def), 'track-card', i === 0 ? { autofocus: '' } : {});
    card.style.cssText = style;
    return card;
  });
  const grid = h('div', { class: 'track-grid' });
  const showTracks = (mirrored: boolean): void => grid.replaceChildren(...cardsOf(mirrored ? MIRROR_TRACKS : tracks));
  const hasMirror = !grandPrix && tracks === TRACKS;
  showTracks(mirror === true && hasMirror);
  const mirrorSwitch: HeadSwitch = {
    label: '鏡像', on: mirror, hints: MIRROR_HINTS,
    onChange: (on) => {
      showTracks(on);
      onMirror(on);
    },
  };
  const trophy = h('div');
  const showTrophy = (difficulty: DifficultyId): void => trophy.replaceChildren(cupRecord(icons, save, difficulty));
  showTrophy(save.difficulty);
  const chooseDifficulty = (difficulty: DifficultyId): void => {
    showTrophy(difficulty);
    onDifficulty(difficulty);
  };
  return {
    root: h('section', { class: 'screen track-screen' },
      screenHead(grandPrix ? '星塵盃' : mode === 'timeTrial' ? '計時挑戰' : '選擇賽道', onBack,
        mode === 'timeTrial' ? headPicker(GHOST_OPTIONS, ghost, onGhost, mirrorSwitch) : headPicker(DIFFICULTIES, save.difficulty, chooseDifficulty, hasMirror ? mirrorSwitch : undefined)),
      grid,
      grandPrix && h('div', { class: 'gp-start' }, trophy, hasProgress && h('p', { class: 'gp-warning' }, '第一戰跑完後，會取代未完成的大獎賽'), button('開始大獎賽', () => onPick(TRACKS[0]), 'btn is-primary', { autofocus: '' })),
      MENU_HINTS()),
    onBack,
  };
};
