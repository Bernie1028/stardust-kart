import type { PromptId } from '../app/Coach';
import type { InputSource } from '../app/InputMode';

export interface PromptText {
  readonly before: string;
  /** 以按鍵樣式顯示的部分。 */
  readonly key: string;
  readonly after: string;
}

const DRIFT_KEY: Readonly<Record<InputSource, string>> = { keyboard: '空白鍵', gamepad: 'RB', touch: '甩尾' };
const ITEM_KEY: Readonly<Record<InputSource, string>> = { keyboard: 'E', gamepad: 'X', touch: '道具鈕' };
const THROTTLE_KEY: Readonly<Record<InputSource, string>> = { keyboard: '↑', gamepad: 'RT', touch: '' };

/** 教學提示的文字，按鍵名稱跟著玩家正在使用的裝置。 */
export const promptText = (prompt: PromptId, source: InputSource): PromptText | null => {
  switch (prompt) {
    case 'throttle': return source === 'touch' ? null : { before: '按住', key: THROTTLE_KEY[source], after: '加速前進' };
    case 'drift': return { before: '轉彎時按住', key: DRIFT_KEY[source], after: source === 'touch' ? '鈕' : '甩尾' };
    case 'charge': return { before: '繼續按住', key: DRIFT_KEY[source], after: '，等火花變色' };
    case 'release': return { before: '放開', key: DRIFT_KEY[source], after: '，加速衝刺！' };
    case 'item': return { before: source === 'touch' ? '點' : '按', key: ITEM_KEY[source], after: '使用道具' };
  }
};
