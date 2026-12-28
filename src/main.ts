import { Game } from './app/Game';
import './ui/styles.css';

const element = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`頁面缺少元素 #${id}`);
  return node as T;
};

const showFatal = (message: string): void => {
  const boot = element('boot');
  boot.textContent = message;
  boot.classList.remove('is-done');
};

try {
  const game = new Game({ canvas: element<HTMLCanvasElement>('stage'), ui: element('ui'), hud: element('hud'), curtain: element('curtain') });
  game.start();
  element('boot').classList.add('is-done');
  // 開發模式提供除錯入口，正式版會被移除
  if (import.meta.env.DEV) Object.assign(window, { game });
} catch (error) {
  console.error(error);
  showFatal('無法啟動遊戲。請確認瀏覽器支援 WebGL 2，並已開啟硬體加速。');
}
