import { wrapAngle } from '../../core/math';
import type { KartContext } from './context';
import type { Kart } from './Kart';
import { applyBoost, hitKart } from './status';
import { isSameLevel } from '../track/level';
import { TUNING as T } from './tuning';

const VERTICAL_REACH = 1.8;

/** 車與車的碰撞：依重量分配推擠，無敵狀態直接撞飛對手。 */
export const resolveKartCollisions = (karts: readonly Kart[], ctx: KartContext): void => {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) collide(karts[i], karts[j], ctx);
  }
};

const collide = (a: Kart, b: Kart, ctx: KartContext): void => {
  if (a.respawn > 0 || b.respawn > 0) return;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const minDistance = T.radius * 2;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDistance * minDistance || Math.abs(a.y - b.y) > VERTICAL_REACH) return;

  if (a.rushing !== b.rushing) {
    const [rusher, victim] = a.rushing ? [a, b] : [b, a];
    if (hitKart(victim, rusher.id, 'rush', ctx)) return;
  }

  const distance = Math.sqrt(distSq) || 0.01;
  const nx = dx / distance;
  const nz = dz / distance;
  const overlap = minDistance - distance;
  const shareA = b.mass / (a.mass + b.mass);
  a.x -= nx * overlap * shareA;
  a.z -= nz * overlap * shareA;
  b.x += nx * overlap * (1 - shareA);
  b.z += nz * overlap * (1 - shareA);

  const relative =
    (Math.sin(a.moveYaw) * a.speed + a.pushX - Math.sin(b.moveYaw) * b.speed - b.pushX) * nx +
    (Math.cos(a.moveYaw) * a.speed + a.pushZ - Math.cos(b.moveYaw) * b.speed - b.pushZ) * nz;
  if (relative <= 0) return;
  const impulse = Math.min(relative, 8) * 0.5 + Math.min(1, relative / 3) * T.bumpImpulse * 0.5;
  a.pushX -= nx * impulse * shareA;
  a.pushZ -= nz * impulse * shareA;
  b.pushX += nx * impulse * (1 - shareA);
  b.pushZ += nz * impulse * (1 - shareA);
  if (relative > 1.5) ctx.events.emit({ type: 'bump', a: a.id, b: b.id, intensity: Math.min(1, relative / 10) });
};

/** 尾流：緊跟對手一段時間後獲得加速。 */
export const updateDraft = (kart: Kart, karts: readonly Kart[], ctx: KartContext, dt: number): void => {
  const eligible = kart.grounded && !kart.stunned && kart.boostTime <= 0 && kart.speed > T.topSpeed * 0.6;
  if (!eligible || !karts.some((other) => isDraftingBehind(kart, other))) {
    kart.draftCharge = Math.max(0, kart.draftCharge - dt * 2);
    return;
  }
  kart.draftCharge += dt;
  if (kart.draftCharge >= T.draftCharge) {
    kart.draftCharge = 0;
    applyBoost(kart, 'draft', T.draftBoost, ctx, 0.95);
  }
};

const isDraftingBehind = (kart: Kart, other: Kart): boolean => {
  if (other === kart || other.respawn > 0 || !isSameLevel(other, kart)) return false;
  const dx = other.x - kart.x;
  const dz = other.z - kart.z;
  const gap = Math.hypot(dx, dz);
  if (gap < T.draftMinGap || gap > T.draftMaxGap) return false;
  return Math.abs(wrapAngle(Math.atan2(dx, dz) - kart.moveYaw)) < T.draftHalfAngle;
};
