import { Game } from './app/Game';
import { button, h } from './ui/dom';
import './ui/styles.css';

const element = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`頁面缺少元素 #${id}`);
  return node as T;
};

const showFatal = (message: string): void => {
  const boot = element('boot');
  const reload = button('重新載入', () => location.reload(), 'btn is-primary');
  boot.replaceChildren(h('div', { class: 'fatal' }, h('p', {}, message), reload));
  boot.classList.remove('is-done');
  reload.focus();
};

try {
  const game = new Game({ canvas: element<HTMLCanvasElement>('stage'), ui: element('ui'), hud: element('hud'), curtain: element('curtain') },
    () => showFatal('遊戲發生錯誤，已經停止。你的設定與紀錄都還在，重新載入後可以繼續玩。'));
  game.start();
  element('boot').classList.add('is-done');
  // 開發模式提供除錯入口，正式版會被移除
  if (import.meta.env.DEV) Object.assign(window, { game });
} catch (error) {
  console.error(error);
  showFatal('無法啟動遊戲。請確認瀏覽器支援 WebGL 2，並已開啟硬體加速。');
}
