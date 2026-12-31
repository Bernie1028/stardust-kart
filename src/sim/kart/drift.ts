import { clamp, lerpAngle } from '../../core/math';
import type { KartContext } from './context';
import type { Kart, KartInput } from './Kart';
import { applyBoost, cancelDrift } from './status';
import { TUNING } from './tuning';

const STEER_THRESHOLD = 0.25;

/** 甩尾加速的強度隨階級提高。 */
export const driftPower = (tier: number): number => 0.92 + tier * 0.05;
/** 由加速事件的強度還原甩尾階級。 */
export const driftTierOf = (power: number): number => Math.round((power - 0.92) / 0.05);

/** 甩尾中的轉向速率；inward 為往彎道內側打的程度（-1 到 1）。 */
export const driftTurnRate = (inward: number): number =>
  TUNING.driftBaseTurn + inward * (inward > 0 ? TUNING.driftSteerIn : TUNING.driftSteerOut);

/** driftTurnRate 的反函數，供電腦車手換算方向盤。 */
export const driftSteerFor = (rate: number): number => {
  const extra = rate - TUNING.driftBaseTurn;
  return clamp(extra / (extra > 0 ? TUNING.driftSteerIn : TUNING.driftSteerOut), -1, 1);
};

const tierFor = (charge: number): number => {
  let tier = 0;
  for (const level of TUNING.driftTiers) if (charge >= level.charge) tier++;
  return tier;
};

const release = (kart: Kart, ctx: KartContext): void => {
  const tier = kart.driftTier;
  cancelDrift(kart);
  kart.yaw = lerpAngle(kart.yaw, kart.moveYaw, TUNING.driftReleaseAlign);
  if (tier > 0) applyBoost(kart, 'drift', TUNING.driftTiers[tier - 1].boost, ctx, driftPower(tier));
};

/** 甩尾狀態機：按下 → 小跳 → 落地時依方向進入甩尾 → 集氣 → 放開加速。 */
export const updateDrift = (kart: Kart, input: KartInput, ctx: KartContext, dt: number): void => {
  const pressed = input.drift && !kart.driftHeld;
  kart.driftHeld = input.drift;

  if (pressed) {
    if (kart.grounded) {
      kart.hopping = true;
      kart.grounded = false;
      kart.vy = Math.max(kart.vy, 0) + TUNING.hopVelocity;
      ctx.events.emit({ type: 'hop', kart: kart.id });
    } else if (kart.trickReady && !kart.tricked) {
      kart.tricked = true;
      ctx.events.emit({ type: 'trick', kart: kart.id });
    }
  }

  if (kart.driftDir === 0) {
    const wantsDrift = input.drift && kart.grounded && Math.abs(input.steer) > STEER_THRESHOLD;
    if (wantsDrift && kart.speed > TUNING.driftMinSpeed) {
      kart.driftDir = Math.sign(input.steer);
      kart.driftCharge = 0;
      kart.driftTier = 0;
    }
    return;
  }

  if (!input.drift) {
    release(kart, ctx);
    return;
  }
  if (kart.speed < TUNING.driftMinSpeed * 0.75) {
    cancelDrift(kart);
    return;
  }
  if (!kart.grounded) return;
  const inward = input.steer * kart.driftDir;
  const cornering = clamp(driftTurnRate(inward) / TUNING.driftFullChargeTurn, 0, 1);
  // 操控好的車手集氣也較快
  kart.driftCharge += dt * kart.handlingStat * (1 + Math.max(0, inward) * TUNING.driftInsideChargeBonus) * cornering;
  const tier = tierFor(kart.driftCharge);
  if (tier > kart.driftTier) {
    kart.driftTier = tier;
    ctx.events.emit({ type: 'driftTier', kart: kart.id, tier });
  }
};
