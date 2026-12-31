import { Color } from 'three';
import type { SimEvent } from '../../sim/events';
import { driftTierOf } from '../../sim/kart/drift';
import type { RaceWorld } from '../../sim/race/RaceWorld';
import type { CameraRig } from '../CameraRig';
import { DRIFT_COLORS, type KartView } from '../kart/KartView';
import { bindImpactEffects } from './impactEffects';
import type { Particles } from './Particles';
import { strongerBoost } from './speedBlur';

const GOLD = new Color(3, 2, 0.4);
const WHITE = new Color(2, 2, 2);
const SMOKE = new Color(0.75, 0.75, 0.8);
const FIREWORK = [new Color(3.2, 0.6, 1.6), new Color(3, 2.2, 0.4), new Color(0.5, 1.8, 3.2), new Color(0.8, 3, 1)];

interface EffectTargets {
  readonly world: RaceWorld;
  readonly views: readonly KartView[];
  readonly particles: Particles;
  readonly camera: CameraRig;
  /** 玩家要求減少動態效果。 */
  readonly calm: boolean;
  /** 全螢幕閃光。 */
  flash(amount: number): void;
}

/** 把模擬事件轉換成一次性視覺特效。回傳取消訂閱函式。 */
export const bindEventEffects = ({ world, views, particles, camera, calm, flash }: EffectTargets): (() => void) => {
  const isPlayer = (id: number): boolean => world.karts[id]?.isPlayer === true;
  const on = <T extends SimEvent['type']>(type: T, handler: (event: Extract<SimEvent, { type: T }>) => void): (() => void) => world.events.on(type, handler);
  const burst = (x: number, y: number, z: number, color: Color, count: number, power: number, size = 0.3): void => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const lift = Math.random();
      const speed = power * (0.4 + Math.random() * 0.6);
      particles.emitGlow({ x, y, z, vx: Math.cos(a) * speed, vy: lift * speed, vz: Math.sin(a) * speed, life: 0.35 + Math.random() * 0.35, size, grow: 0.2, color, gravity: 9, drag: 1.2, stretch: 0.16 });
    }
  };
  const burstAt = (id: number, color: Color, count: number, power: number): void => {
    const p = views[id].root.position;
    burst(p.x, p.y + 0.7, p.z, color, count, power);
  };

  const offs = [
    on('land', (e) => {
      views[e.kart].punch(0.35 + e.impact * 0.65);
      if (isPlayer(e.kart) && e.impact > 0.4) camera.shake(e.impact * 0.35);
      if (e.impact < 0.4) return;
      const p = views[e.kart].root.position;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        particles.emitSmoke({ x: p.x, y: p.y + 0.15, z: p.z, vx: Math.cos(a) * 5, vy: 0.6, vz: Math.sin(a) * 5, life: 0.5, size: 0.6, grow: 2.6, color: SMOKE, alpha: 0.32, drag: 4 });
      }
    }),
    on('driftTier', (e) => burstAt(e.kart, DRIFT_COLORS[e.tier], 12, 6)),
    on('boost', (e) => {
      views[e.kart].boostKind = strongerBoost(views[e.kart].boostKind, e.kind);
      if (isPlayer(e.kart)) camera.shake(e.kind === 'item' || e.kind === 'start' ? 0.35 : e.kind === 'drift' ? 0.1 + driftTierOf(e.power) * 0.08 : 0.2);
      burstAt(e.kart, FIREWORK[1], 10, 7);
    }),
    on('trick', (e) => burstAt(e.kart, FIREWORK[Math.floor(Math.random() * 4)], 18, 7)),
    bindImpactEffects({ world, views, particles, camera, calm }),
    on('hit', (e) => {
      if (isPlayer(e.kart)) camera.shake(0.75);
      else if (isPlayer(e.by)) camera.shake(0.18);
      views[e.kart].punch(0.8);
      burstAt(e.kart, FIREWORK[0], 26, 9);
    }),
    on('shieldBreak', (e) => burstAt(e.kart, FIREWORK[2], 30, 8)),
    on('itemBox', (e) => burstAt(e.kart, FIREWORK[Math.floor(Math.random() * 4)], 18, 8)),
    on('coin', (e) => burstAt(e.kart, GOLD, 6, 4)),
    on('animalHit', (e) => {
      burst(e.x, e.y, e.z, FIREWORK[1], 16, 7);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        particles.emitSmoke({ x: e.x, y: e.y, z: e.z, vx: Math.cos(a) * 3, vy: 1.2, vz: Math.sin(a) * 3, life: 0.6, size: 0.7, grow: 2.2, color: SMOKE, alpha: 0.4, drag: 3 });
      }
    }),
    on('bounce', (e) => burst(e.x, e.y, e.z, FIREWORK[3], 8, 6)),
    on('emp', () => {
      flash(0.75);
      camera.shake(0.5);
    }),
    on('explosion', (e) => {
      const distance = Math.hypot(e.x - (world.player?.x ?? 1e9), e.z - (world.player?.z ?? 1e9));
      if (distance < 45) camera.shake(0.8 * (1 - distance / 45));
      particles.emitGlow({ x: e.x, y: e.y + 1, z: e.z, life: 0.25, size: e.radius * 2.6, grow: 1.5, color: WHITE, alpha: 0.8 });
      for (let i = 0; i < 90; i++) {
        // 球面均勻分布，呈現煙火形狀
        const u = Math.random() * 2 - 1;
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(1 - u * u);
        const speed = 13 + Math.random() * 5;
        particles.emitGlow({ x: e.x, y: e.y + 1, z: e.z, vx: Math.cos(a) * r * speed, vy: Math.abs(u) * speed, vz: Math.sin(a) * r * speed, life: 0.6 + Math.random() * 0.5, size: 0.42, grow: 0.15, color: FIREWORK[i % 4], gravity: 12, drag: 1.6, stretch: 0.12 });
      }
      for (let i = 0; i < 12; i++) particles.emitSmoke({ x: e.x, y: e.y + 1, z: e.z, vx: (Math.random() - 0.5) * 9, vy: 2 + Math.random() * 3, vz: (Math.random() - 0.5) * 9, life: 0.9, size: 1.8, grow: 2.6, color: SMOKE, alpha: 0.35, drag: 2 });
    }),
    on('respawn', (e) => burstAt(e.kart, FIREWORK[2], 16, 5)),
    on('fall', (e) => {
      if (isPlayer(e.kart)) camera.snap();
    }),
    on('finish', (e) => {
      if (!isPlayer(e.kart)) return;
      const p = views[e.kart].root.position;
      for (let i = 0; i < 6; i++) burst(p.x + (Math.random() - 0.5) * 14, p.y + 4 + Math.random() * 3, p.z + (Math.random() - 0.5) * 14, FIREWORK[i % 4], 26, 11, 0.4);
    }),
  ];
  return () => offs.forEach((off) => off());
};
