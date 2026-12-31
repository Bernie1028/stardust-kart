import type { BoostKind, HitCause } from '../events';
import type { KartContext } from './context';
import type { Kart } from './Kart';
import { TUNING } from './tuning';

const tick = (value: number, dt: number): number => (value > dt ? value - dt : 0);

export const tickTimers = (kart: Kart, dt: number): void => {
  kart.boostTime = tick(kart.boostTime, dt);
  kart.spinTime = tick(kart.spinTime, dt);
  kart.invulnerable = tick(kart.invulnerable, dt);
  kart.shield = tick(kart.shield, dt);
  kart.prism = tick(kart.prism, dt);
  kart.comet = tick(kart.comet, dt);
  kart.shrink = tick(kart.shrink, dt);
  kart.stall = tick(kart.stall, dt);
  kart.held = tick(kart.held, dt);
};

export const applyBoost = (kart: Kart, kind: BoostKind, duration: number, ctx: KartContext, power = 1): void => {
  // 加速不疊加時間，取較長者，避免連鎖後失控
  kart.boostPower = kart.boostTime > 0 ? Math.max(kart.boostPower, power) : power;
  kart.boostTime = Math.max(kart.boostTime, duration);
  ctx.events.emit({ type: 'boost', kart: kart.id, kind, power });
};

export const cancelDrift = (kart: Kart): void => {
  kart.driftDir = 0;
  kart.driftCharge = 0;
  kart.driftTier = 0;
  kart.hopping = false;
};

/** 讓車輛被擊中打滑。回傳是否真的命中（無敵或護盾會擋下）。 */
export const hitKart = (kart: Kart, by: number, cause: HitCause, ctx: KartContext): boolean => {
  if (kart.untouchable) return false;
  if (kart.shield > 0) {
    kart.shield = 0;
    kart.invulnerable = 0.8;
    ctx.events.emit({ type: 'shieldBreak', kart: kart.id });
    return false;
  }
  cancelDrift(kart);
  kart.boostTime = 0;
  kart.spinTime = TUNING.spinTime;
  kart.invulnerable = TUNING.spinTime + TUNING.spinInvulnerable;
  kart.coins = Math.max(0, kart.coins - TUNING.coinsLostOnHit);
  ctx.events.emit({ type: 'hit', kart: kart.id, by, cause });
  return true;
};
