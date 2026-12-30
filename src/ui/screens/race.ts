import type { IconSet } from '../../render/IconStudio';
import type { TrackDef } from '../../data/types';
import type { GrandPrix } from '../../sim/race/GrandPrix';
import type { RaceResult } from '../../sim/race/RaceWorld';
import { button, formatTime, h, icon } from '../dom';
import type { Screen } from '../UiManager';

/** 結算畫面出現時玩家可能仍在按鍵。 */
const RESULT_CONFIRM_DELAY = 900;

export const introScreen = (track: TrackDef, label: string, onSkip: () => void): Screen => ({
  root: h('section', { class: 'screen intro-screen', onClick: onSkip }, h('div', { class: 'intro-card' }, h('small', {}, label), h('h1', {}, track.name), h('p', {}, track.tagline)),
    h('p', { class: 'touch-only tap-hint' }, '點一下畫面略過'), h('footer', { class: 'hints' }, h('span', {}, h('kbd', {}, 'Enter'), '略過'))),
  onAction: (action) => {
    if (action === 'confirm') onSkip();
    return true;
  },
});

interface PauseOptions {
  readonly onResume: () => void;
  readonly onRestart: (() => void) | null;
  readonly onSettings: () => void;
  readonly onQuit: () => void;
}

export const pauseScreen = ({ onResume, onRestart, onSettings, onQuit }: PauseOptions): Screen => ({
  root: h('section', { class: 'screen pause-screen' }, h('div', { class: 'panel pause-panel' }, h('h1', {}, '暫停'),
    button('繼續比賽', onResume, 'btn is-primary'), onRestart && button('重新開始', onRestart), button('設定', onSettings), button('離開比賽', onQuit))),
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

export const timeTrialResultScreen = (result: RaceResult, previousBest: number | undefined, actions: ResultOptions['actions']): Screen => {
  const isRecord = previousBest === undefined || result.time < previousBest;
  const delta = previousBest === undefined ? null : result.time - previousBest;
  return {
    confirmDelayMs: RESULT_CONFIRM_DELAY,
    root: h('section', { class: 'screen result-screen' },
      h('header', { class: 'screen-head' }, h('h1', {}, isRecord ? '新紀錄！' : '完成')),
      h('div', { class: 'panel tt-result' }, h('strong', {}, formatTime(result.time)),
        delta !== null && h('p', { class: delta < 0 ? 'is-faster' : 'is-slower' }, `${delta < 0 ? '−' : '+'}${Math.abs(delta).toFixed(3)} 秒`),
        h('p', {}, `最快單圈 ${formatTime(result.bestLap)}`)),
      actionRow(actions)),
  };
};

export const gpStandingsScreen = (icons: IconSet, gp: GrandPrix, onNext: () => void): Screen => {
  const over = gp.isOver;
  const heading = !over ? `總積分（${gp.raceIndex}/${gp.trackIds.length}）` : gp.playerRank === 1 ? '星塵盃冠軍！' : `大獎賽總名次：第 ${gp.playerRank} 名`;
  return {
    confirmDelayMs: RESULT_CONFIRM_DELAY,
    root: h('section', { class: `screen result-screen${over ? ' is-final' : ''}` },
      h('header', { class: 'screen-head' }, h('h1', {}, heading)),
      h('ol', { class: 'result-list' }, ...gp.standings.map((s, i) => h('li', { class: s.isPlayer ? 'is-player' : '', style: `--delay:${i * 60}ms;--paint:${s.character.paint}` },
        h('b', {}, String(i + 1)), icon(icons.portraits[s.character.id], 'face'), h('span', {}, s.character.name), h('small', {}, `+${s.gained}`), h('time', {}, `${s.points} 分`)))),
      actionRow([{ label: over ? '回到主選單' : '下一場', run: onNext }])),
  };
};
