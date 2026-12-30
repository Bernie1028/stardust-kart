import type { Settings } from '../../app/SaveData';
import { ITEMS, ITEM_IDS } from '../../data/items';
import { QUALITY, type QualityId } from '../../render/quality';
import type { IconSet } from '../../render/IconStudio';
import { TUNING } from '../../sim/kart/tuning';
import { button, h, icon, screenHead } from '../dom';
import type { Screen } from '../UiManager';

interface ControlHelp {
  readonly action: string;
  readonly keyboard: string;
  readonly gamepad: string;
  readonly touch: string;
}

const CONTROLS: readonly ControlHelp[] = [
  { action: '加速', keyboard: '↑ / W', gamepad: 'A 或 RT', touch: '自動加速' },
  { action: '煞車、倒車', keyboard: '↓ / S', gamepad: 'B 或 LT', touch: '按住「煞車」' },
  { action: '轉向', keyboard: '← → / A D', gamepad: '左類比', touch: '搖桿往左右推' },
  { action: '小跳、甩尾', keyboard: '空白鍵 / Shift', gamepad: 'RB', touch: '按住「甩尾」' },
  { action: '使用道具', keyboard: 'E / X / Enter', gamepad: 'X 或 LB', touch: '點道具鈕' },
  { action: '往後丟', keyboard: '煞車＋道具', gamepad: 'LT＋X', touch: '道具鈕往下滑再放開' },
  { action: '看後方', keyboard: 'Q / C', gamepad: 'Y', touch: '道具鈕往下滑並按住' },
  { action: '暫停', keyboard: 'Esc / P', gamepad: 'Start', touch: '右上角暫停鈕' },
];

const TIPS: readonly { term: string; text: string; touch?: string }[] = [
  { term: '甩尾集氣', text: '轉彎時按住甩尾，火花由藍轉橘再轉紫，放開後加速越久。往彎內打方向集氣較快。' },
  { term: '起跑加速', text: '倒數「1」出現後，稍等一下就踩住油門。更早踩著不放會熄火。', touch: '倒數時甩尾鈕會變成「起跑」。「1」出現後稍等一下就按住它，太早按住會熄火；不按也會正常起步。' },
  { term: '跳台特技', text: '離開跳台後在空中按甩尾，落地獲得加速。' },
  { term: '尾流', text: '緊跟在對手正後方約一秒，就能獲得加速。' },
  { term: '金幣', text: `最多 ${TUNING.coinMax} 枚，每枚都會提高極速，被擊中掉 ${TUNING.coinsLostOnHit} 枚，掉出賽道掉 ${TUNING.coinsLostOnFall} 枚。` },
];

const controlTable = (): HTMLElement => {
  const row = (tag: 'th' | 'td', { action, keyboard, gamepad, touch }: ControlHelp): HTMLElement =>
    h('tr', {}, h(tag, {}, action), h(tag, { class: 'no-touch' }, keyboard), h(tag, { class: 'no-touch' }, gamepad), h(tag, { class: 'touch-only' }, touch));
  return h('table', { class: 'panel' },
    h('thead', {}, row('th', { action: '動作', keyboard: '鍵盤', gamepad: '手把', touch: '觸控' })),
    h('tbody', {}, ...CONTROLS.map((control) => row('td', control))));
};

const tipList = (): HTMLElement =>
  h('dl', { class: 'panel' }, ...TIPS.flatMap(({ term, text, touch }) => [
    h('dt', {}, term),
    h('dd', { class: touch ? 'no-touch' : '' }, text),
    touch ? h('dd', { class: 'touch-only' }, touch) : null,
  ]));

const itemList = (icons: IconSet): HTMLElement =>
  h('ul', { class: 'panel item-list' }, ...ITEM_IDS.map((id) =>
    h('li', {}, icon(icons.items[id], 'item-icon'), h('span', {}, h('strong', {}, ITEMS[id].name), h('small', {}, ITEMS[id].hint)))));

export const helpScreen = (icons: IconSet, onBack: () => void): Screen => ({
  root: h('section', { class: 'screen panel-screen' },
    screenHead('操作說明', onBack),
    h('div', { class: 'help-grid' }, controlTable(), tipList(), itemList(icons)),
    button('返回', onBack, 'btn is-primary no-touch')),
  onBack,
});

type Choice<T extends string> = readonly [value: T, text: string];

const choiceRow = <T extends string>(label: string, options: readonly Choice<T>[], selected: T, onPick: (value: T) => void, className = ''): HTMLElement => {
  const buttons = options.map(([value, text]) => button(text, () => pick(value), 'seg'));
  const mark = (value: T): void => options.forEach(([v], i) => {
    buttons[i].classList.toggle('is-on', v === value);
    buttons[i].setAttribute('aria-pressed', String(v === value));
  });
  const pick = (value: T): void => {
    mark(value);
    onPick(value);
  };
  mark(selected);
  return h('div', { class: `setting ${className}`, attrs: { role: 'group', 'aria-label': label } }, h('span', {}, label), h('div', { class: 'segments' }, ...buttons));
};

const sliderRow = (label: string, value: number, onChange: (value: number) => void): HTMLElement => {
  const input = h('input', { attrs: { type: 'range', min: '0', max: '1', step: '0.1', value: String(value), 'aria-label': label }, data: { nav: '' } });
  input.addEventListener('input', () => onChange(Number(input.value)));
  return h('label', { class: 'setting' }, h('span', {}, label), input);
};

export const settingsScreen = (settings: Settings, onChange: (next: Settings) => void, onBack: () => void, canVibrate: boolean): Screen => {
  let current = settings;
  const apply = (patch: Partial<Settings>): void => {
    current = { ...current, ...patch };
    onChange(current);
  };
  const qualities = (Object.keys(QUALITY) as QualityId[]).map((id) => [id, QUALITY[id].name] as const);
  return {
    root: h('section', { class: 'screen panel-screen' },
      screenHead('設定', onBack),
      h('div', { class: 'panel settings' },
        sliderRow('音樂音量', settings.music, (music) => apply({ music })),
        sliderRow('音效音量', settings.sfx, (sfx) => apply({ sfx })),
        choiceRow('轉向靈敏度', [['low', '低'], ['medium', '中'], ['high', '高']], settings.steerSensitivity, (steerSensitivity) => apply({ steerSensitivity }), 'touch-only'),
        choiceRow('搖桿位置', [['left', '左手'], ['right', '右手']], settings.swapHands ? 'right' : 'left', (side) => apply({ swapHands: side === 'right' }), 'touch-only'),
        choiceRow('畫質', qualities, settings.quality, (quality) => apply({ quality })),
        canVibrate && choiceRow('震動', [['off', '關'], ['on', '開']], settings.haptics ? 'on' : 'off', (v) => apply({ haptics: v === 'on' })),
        choiceRow('自動油門', [['off', '關'], ['on', '開']], settings.autoAccelerate ? 'on' : 'off', (v) => apply({ autoAccelerate: v === 'on' }), 'no-touch'),
        h('p', { class: 'setting-note' }, '植被密度與陰影解析度會在下一場比賽套用。')),
      button('完成', onBack, 'btn is-primary no-touch')),
    onBack,
  };
};
