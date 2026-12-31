import { medalFor, timeTrialGoal } from '../../app/medals';
import { medalBadge } from '../medals';
import type { IconSet } from '../../render/IconStudio';
import type { TrackDef } from '../../data/types';
import type { GpOutcome } from '../../app/goals';
import type { GrandPrix } from '../../sim/race/GrandPrix';
import type { RaceResult } from '../../sim/race/RaceWorld';
import { button, formatTime, h, icon } from '../dom';
import { cupImage, starRow } from '../trophies';
import type { Screen } from '../UiManager';

/** 結算畫面出現時玩家可能仍在按鍵。 */
const RESULT_CONFIRM_DELAY = 900;

/** goals 為計時挑戰的獎牌門檻。 */
export const introScreen = (track: TrackDef, label: string, onSkip: () => void, goals: HTMLElement | null): Screen => ({
  root: h('section', { class: 'screen intro-screen', onClick: onSkip }, h('div', { class: 'intro-card' }, h('small', {}, label), h('h1', {}, track.name), h('p', {}, track.tagline), goals),
    h('p', { class: 'touch-only tap-hint' }, '點一下畫面略過'), h('footer', { class: 'hints' }, h('span', {}, h('kbd', {}, 'Enter'), '略過'))),
  onAction: (action) => {
    if (action === 'confirm') onSkip();
    return true;
  },
});

interface PauseOptions {
  /** 離開會影響什麼。 */
  readonly note: string | null;
  readonly onResume: () => void;
  readonly onRestart: (() => void) | null;
  readonly onSettings: () => void;
  readonly onQuit: () => void;
}

export const pauseScreen = ({ note, onResume, onRestart, onSettings, onQuit }: PauseOptions): Screen => ({
  root: h('section', { class: 'screen pause-screen' }, h('div', { class: 'panel pause-panel' }, h('h1', {}, '暫停'),
    button('繼續比賽', onResume, 'btn is-primary'), onRestart && button('重新開始', onRestart), button('設定', onSettings), button('離開比賽', onQuit), note && h('p', { class: 'pause-note' }, note))),
  onBack: onResume,
  onAction: (action) => {
    if (action !== 'pause') return false;
    onResume();
    return true;
  },
});

interface ResultOptions {
  readonly icons: IconSet;
  readonly results: readonly RaceResult[];
  /** 給玩家的一句建議。 */
  readonly note?: string | null;
  readonly actions: readonly { label: string; run: () => void }[];
}

const actionRow = (actions: ResultOptions['actions']): HTMLElement =>
  h('div', { class: 'result-actions' }, ...actions.map((a, i) => button(a.label, a.run, i === 0 ? 'btn is-primary' : 'btn')));

export const resultScreen = ({ icons, results, note, actions }: ResultOptions): Screen => {
  const player = results.find((r) => r.isPlayer);
  return {
    confirmDelayMs: RESULT_CONFIRM_DELAY,
    root: h('section', { class: 'screen result-screen' },
      h('header', { class: 'screen-head' }, h('h1', {}, player ? `第 ${player.rank} 名` : '比賽結果')),
      h('ol', { class: 'result-list' }, ...results.map((r, i) => h('li', { class: r.isPlayer ? 'is-player' : '', style: `--delay:${i * 60}ms;--paint:${r.character.paint}` },
        h('b', {}, String(r.rank)), icon(icons.portraits[r.character.id], 'face'), h('span', {}, r.character.name), h('time', {}, formatTime(r.time))))),
      note && h('p', { class: 'result-note' }, note),
      actionRow(actions)),
  };
};

export const timeTrialResultScreen = (trackId: string, result: RaceResult, previousBest: number | undefined, actions: ResultOptions['actions']): Screen => {
  const isRecord = previousBest === undefined || result.time < previousBest;
  const medal = medalFor(trackId, result.time);
  const delta = previousBest === undefined ? null : result.time - previousBest;
  return {
    confirmDelayMs: RESULT_CONFIRM_DELAY,
    root: h('section', { class: 'screen result-screen' },
      h('header', { class: 'screen-head' }, h('h1', {}, isRecord ? '新紀錄！' : '完成')),
      h('div', { class: 'panel tt-result' }, h('div', { class: 'tt-time' }, medal && medalBadge(medal), h('strong', {}, formatTime(result.time))),
        delta !== null && h('p', { class: delta < 0 ? 'is-faster' : 'is-slower' }, `${delta < 0 ? '−' : '+'}${Math.abs(delta).toFixed(3)} 秒`),
        h('p', {}, `最快單圈 ${formatTime(result.bestLap)}`),
        h('p', { class: 'tt-goal' }, timeTrialGoal(trackId, result.time, previousBest))),
      actionRow(actions)),
  };
};

export const gpStandingsScreen = (icons: IconSet, gp: GrandPrix, cup: string, actions: ResultOptions['actions']): Screen => {
  const over = gp.isOver;
  const heading = !over ? `總積分（${gp.raceIndex}/${gp.trackIds.length}）` : gp.playerRank === 1 ? `${cup}冠軍！` : `${cup}總名次：第 ${gp.playerRank} 名`;
  return {
    confirmDelayMs: RESULT_CONFIRM_DELAY,
    root: h('section', { class: 'screen result-screen' },
      h('header', { class: 'screen-head' }, h('h1', {}, heading)),
      h('ol', { class: 'result-list' }, ...gp.standings.map((s, i) => h('li', { class: s.isPlayer ? 'is-player' : '', style: `--delay:${i * 60}ms;--paint:${s.character.paint}` },
        h('b', {}, String(i + 1)), icon(icons.portraits[s.character.id], 'face'), h('span', {}, s.character.name), h('small', {}, `+${s.gained}`), h('time', {}, `${s.points} 分`)))),
      actionRow(actions)),
  };
};

const PODIUM_TITLES = ['冠軍', '亞軍', '季軍'];

interface PodiumLabels {
  readonly cup: string;
  readonly difficulty: string;
}

/** 頒獎典禮的成績面板；頒獎台由 PodiumView 繪製。 */
export const podiumScreen = (icons: IconSet, outcome: GpOutcome, { cup, difficulty }: PodiumLabels, actions: ResultOptions['actions']): Screen => ({
  confirmDelayMs: RESULT_CONFIRM_DELAY,
  root: h('section', { class: 'screen result-screen podium-screen' }, h('div', { class: 'panel podium-panel' },
    h('small', {}, `${cup}・${difficulty}`),
    h('h1', {}, outcome.rank <= PODIUM_TITLES.length ? `${cup}${PODIUM_TITLES[outcome.rank - 1]}！` : `總名次第 ${outcome.rank} 名`),
    h('div', { class: 'podium-score' }, cupImage(icons, outcome.rank), h('div', {}, starRow(outcome.stars), h('strong', {}, `${outcome.points} 分`)),
      outcome.isBest && h('b', { class: 'best-tag' }, '最佳成績')),
    h('p', {}, outcome.goal),
    outcome.unlocksMirror && h('p', { class: 'unlock-note' }, '鏡像賽道已解鎖！可在單場競速與計時挑戰選擇'),
    actionRow(actions))),
});
