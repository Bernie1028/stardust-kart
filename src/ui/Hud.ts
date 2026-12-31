import { ITEMS } from '../data/items';
import { formatLimit } from '../app/medals';
import { MEDAL_TIMES } from '../data/medals';
import type { CupId } from '../data/types';
import type { IconSet } from '../render/IconStudio';
import { TUNING } from '../sim/kart/tuning';
import type { RaceWorld } from '../sim/race/RaceWorld';
import type { PromptText } from './coachText';
import { formatTime, h, icon } from './dom';
import { hitText } from './hitText';
import { slotView } from './itemSlot';
import { medalBadge } from './medals';
import { drawTrackMap, type MapProjection } from './minimap';

const MAP_SIZE = 420;
const SPEED_DISPLAY = 4.4;
const WRONG_WAY_DELAY = 0.7;
const THREAT_RANGE = 75;
/** 這段時間內打中的對手合併成一則訊息。 */
const HIT_GROUP_TIME = 0.4;
const RANK_COLORS = ['#ffd23e', '#dfe7f5', '#ffa25c'];

/** 比賽 HUD。只在數值改變時寫入 DOM，避免每幀觸發版面計算。 */
export class Hud {
  readonly root: HTMLElement;
  private readonly rank = h('div', { class: 'hud-rank' });
  private readonly lap = h('span', { class: 'hud-lap-value' });
  private readonly time = h('div', { class: 'hud-time' });
  private readonly laps = h('div', { class: 'hud-laps' });
  private readonly speed = h('span', { class: 'hud-speed-value' });
  private readonly speedBar = h('i');
  private readonly coins = h('span');
  private readonly slots: readonly { root: HTMLElement; image: HTMLImageElement; uses: HTMLElement }[];
  private readonly ladder = h('div', { class: 'hud-ladder' });
  private readonly rows: readonly HTMLElement[];
  private readonly center = h('div', { class: 'hud-center' });
  private readonly toast = h('div', { class: 'hud-toast' });
  private readonly coach = h('div', { class: 'hud-coach' });
  private readonly warning = h('div', { class: 'hud-warning' });
  private readonly tierMeter = h('div', { class: 'hud-tier' }, h('i'), h('i'), h('i'));
  private readonly mapBase = h('canvas');
  private readonly mapDots = h('canvas');
  private readonly projection: MapProjection;
  private readonly cache = new Map<string, string>();
  private readonly portraits = new Map<number, HTMLImageElement>();
  private readonly offs: (() => void)[];
  private hits: { readonly at: number; readonly count: number } = { at: -Infinity, count: 0 };

  constructor(private readonly world: RaceWorld, private readonly icons: IconSet, bestTime: number | undefined, demoMedal: CupId | null = null) {
    this.slots = [0, 1].map((i) => {
      const image = icon('', 'hud-item-icon');
      const uses = h('b');
      return { root: h('div', { class: `hud-item hud-item-${i}` }, image, uses), image, uses };
    });
    this.rows = world.karts.map((kart) => h('div', { class: `hud-row${kart.isPlayer ? ' is-player' : ''}` }, h('b'), icon(icons.portraits[kart.character.id], 'hud-row-face')));
    this.ladder.append(...this.rows);
    this.projection = drawTrackMap(this.mapBase, world.track, MAP_SIZE, 13, '#ffffff', 'rgba(12,14,34,0.75)');
    this.mapDots.width = this.mapDots.height = MAP_SIZE;
    for (const kart of world.karts) {
      const image = new Image();
      image.src = icons.portraits[kart.character.id];
      this.portraits.set(kart.id, image);
    }
    const solo = world.karts.length === 1;
    this.root = h('div', { class: `hud${solo ? ' is-solo' : ''}` },
      h('div', { class: 'hud-top-left' }, h('div', { class: 'hud-items' }, this.slots[0].root, this.slots[1].root), !solo && this.ladder),
      h('div', { class: 'hud-top-right' },
        h('div', { class: 'hud-lap' }, h('small', {}, '圈'), this.lap), this.time, this.laps,
        solo && h('div', { class: 'hud-best' }, `最佳 ${bestTime ? formatTime(bestTime) : '尚無紀錄'}`),
        demoMedal && h('div', { class: 'hud-goal' }, medalBadge(demoMedal), `示範車 ${formatLimit(MEDAL_TIMES[world.setup.track.id][demoMedal])}`)),
      h('div', { class: 'hud-map' }, this.mapBase, this.mapDots),
      h('div', { class: 'hud-bottom-left' }, !solo && this.rank, h('div', { class: 'hud-coins' }, h('i', { class: 'coin' }), this.coins)),
      h('div', { class: 'hud-speed' }, this.speed, h('small', {}, 'km/h'), h('div', { class: 'hud-speed-bar' }, this.speedBar)),
      this.tierMeter, this.warning, this.center, this.toast, this.coach);
    this.offs = this.bind();
  }

  update(): void {
    const { world } = this;
    const kart = world.player;
    if (!kart) return;
    this.setText(this.lap, 'lap', `${Math.min(world.setup.track.laps, Math.max(1, kart.lap + 1))}/${world.setup.track.laps}`);
    this.setText(this.time, 'time', formatTime(kart.finished ? kart.finishTime : world.time));
    this.setText(this.coins, 'coins', String(kart.coins));
    this.setText(this.speed, 'speed', String(Math.round(Math.abs(kart.speed) * SPEED_DISPLAY)));
    this.setStyle(this.speedBar, 'speedBar', 'transform', `scaleX(${Math.min(1, Math.abs(kart.speed) / (TUNING.topSpeed * 1.35)).toFixed(2)})`);
    this.setClass(this.speedBar, 'boosting', kart.boostTime > 0);
    this.setText(this.rank, 'rank', String(kart.rank), () => {
      this.rank.style.color = RANK_COLORS[kart.rank - 1] ?? '#ffffff';
      this.pop(this.rank);
    });
    this.updateItems();
    this.updateLadder();
    this.updateWarnings();
    const tier = kart.driftDir !== 0 ? String(kart.driftTier) : '';
    if (this.changed('tier', tier)) this.tierMeter.dataset.tier = tier;
    this.drawMap();
  }

  /** 畫面中央的大字（倒數、開始、完賽）。 */
  announce(text: string, className = ''): void {
    const node = h('div', { class: `announce ${className}` }, text);
    this.center.replaceChildren(node);
    node.addEventListener('animationend', () => node.remove());
  }

  notify(text: string, tone: '' | 'is-good' | 'is-bad' = ''): void {
    const node = h('div', { class: `toast ${tone}` }, text);
    this.toast.replaceChildren(node);
    node.addEventListener('animationend', () => node.remove());
  }

  /** 按了道具鍵但沒有道具：晃一下空欄位。 */
  denyItem(): void {
    this.slots[0].root.animate([{ translate: '-6px' }, { translate: '6px' }, { translate: '-3px' }, { translate: '0' }], { duration: 200 });
  }

  /** 新手教學提示；null 代表隱藏。 */
  showPrompt(prompt: PromptText | null): void {
    if (!this.changed('coach', prompt ? `${prompt.before}${prompt.key}${prompt.after}` : '')) return;
    this.coach.classList.toggle('is-visible', prompt !== null);
    // 隱藏時保留文字，淡出過程才不會先變空白
    if (prompt) this.coach.replaceChildren(prompt.before, h('kbd', {}, prompt.key), prompt.after);
  }

  dispose(): void {
    this.offs.forEach((off) => off());
    this.root.remove();
  }

  private bind(): (() => void)[] {
    const { events, setup, player } = this.world;
    const mine = (id: number): boolean => id === player?.id;
    return [
      events.on('countdown', (e) => this.announce(String(e.value), 'count')),
      events.on('go', () => this.announce('GO!', 'go')),
      events.on('boost', (e) => {
        if (!mine(e.kart)) return;
        if (e.kind === 'start') this.notify(e.power > 1 ? '完美起跑！' : '起跑加速！');
        if (e.kind === 'draft') this.notify('尾流加速！');
      }),
      events.on('stall', (e) => mine(e.kart) && this.notify('油門太早，熄火了！')),
      events.on('trick', (e) => mine(e.kart) && this.notify('特技！')),
      events.on('hit', (e) => {
        if (player?.finished) return;
        if (mine(e.kart)) this.notify(hitText(e.cause, mine(e.by) ? null : this.world.karts[e.by]?.character.name ?? null), 'is-bad');
        else if (mine(e.by)) this.confirmHit(this.world.karts[e.kart].character.name);
      }),
      events.on('shieldBreak', (e) => mine(e.kart) && this.notify('泡泡盾擋下了攻擊！', 'is-good')),
      events.on('lap', (e) => {
        if (!mine(e.kart)) return;
        this.laps.append(h('div', {}, `第 ${e.lap} 圈 ${formatTime(e.time)}`));
        this.announce(e.lap === setup.track.laps - 1 ? '最後一圈！' : `第 ${e.lap + 1} 圈`, 'lap');
      }),
      events.on('finish', (e) => mine(e.kart) && this.announce('完賽！', 'finish')),
      events.on('itemReady', (e) => mine(e.kart) && this.notify(`${ITEMS[e.item].name}：${ITEMS[e.item].hint}`)),
    ].map((off) => () => void off());
  }

  private confirmHit(name: string): void {
    const { time } = this.world;
    const count = time - this.hits.at < HIT_GROUP_TIME ? this.hits.count + 1 : 1;
    this.hits = { at: time, count };
    this.notify(count === 1 ? `打中${name}！` : `打中 ${count} 名對手！`, 'is-good');
  }

  private updateItems(): void {
    const kart = this.world.player!;
    this.slots.forEach((slot, i) => {
      const { id, held, rolling, uses } = slotView(kart, i);
      const key = `slot${i}`;
      if (this.changed(key, `${id}${rolling}`)) {
        slot.image.style.visibility = id ? 'visible' : 'hidden';
        if (id) slot.image.src = this.icons.items[id];
        slot.root.classList.toggle('is-empty', id === null);
        slot.root.classList.toggle('is-rolling', rolling);
        slot.root.classList.toggle('is-filled', held);
        if (held) this.pop(slot.root);
      }
      this.setText(slot.uses, `${key}uses`, uses);
    });
  }

  private updateLadder(): void {
    const { karts } = this.world;
    if (karts.length === 1) return;
    karts.forEach((kart, i) => {
      if (!this.changed(`row${i}`, String(kart.rank))) return;
      this.rows[i].style.transform = `translateY(${(kart.rank - 1) * 100}%)`;
      this.rows[i].firstElementChild!.textContent = String(kart.rank);
    });
    karts.forEach((kart, i) => {
      const hurt = kart.spinTime > 0 || kart.respawn > 0;
      if (this.changed(`hurt${i}`, String(hurt))) this.rows[i].classList.toggle('is-hurt', hurt);
    });
  }

  private updateWarnings(): void {
    const kart = this.world.player!;
    const threat = this.world.threatDistance(kart);
    const text = kart.wrongWay > WRONG_WAY_DELAY ? '逆向行駛' : threat < THREAT_RANGE ? '追蹤物接近！' : '';
    if (!this.changed('warning', text)) return;
    this.warning.textContent = text;
    this.warning.classList.toggle('is-visible', text !== '');
  }

  private drawMap(): void {
    const ctx = this.mapDots.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, MAP_SIZE, MAP_SIZE);
    const { standings, player } = this.world;
    for (let i = standings.length - 1; i >= 0; i--) if (standings[i] !== player) this.drawFace(ctx, standings[i].id, 17, '#ffffff');
    if (player) this.drawFace(ctx, player.id, 25, '#ffd23e');
  }

  private drawFace(ctx: CanvasRenderingContext2D, id: number, radius: number, ring: string): void {
    const kart = this.world.karts[id];
    const x = this.projection.x(kart.x);
    const y = this.projection.y(kart.z);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = kart.character.paint;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = ring;
    ctx.stroke();
    const image = this.portraits.get(id);
    if (image?.complete && image.naturalWidth > 0) ctx.drawImage(image, x - radius, y - radius, radius * 2, radius * 2);
  }

  private changed(key: string, value: string): boolean {
    if (this.cache.get(key) === value) return false;
    this.cache.set(key, value);
    return true;
  }

  private setText(node: HTMLElement, key: string, value: string, onChange?: () => void): void {
    if (!this.changed(key, value)) return;
    node.textContent = value;
    onChange?.();
  }

  private setStyle(node: HTMLElement, key: string, property: string, value: string): void {
    if (this.changed(key, value)) node.style.setProperty(property, value);
  }

  private setClass(node: HTMLElement, className: string, on: boolean): void {
    if (this.changed(`class-${className}`, String(on))) node.classList.toggle(className, on);
  }

  private pop(node: HTMLElement): void {
    node.animate([{ scale: '1.35' }, { scale: '1' }], { duration: 260, easing: 'cubic-bezier(.2,1.6,.4,1)' });
  }
}
