import { clamp, damp, dampAngle, wrapAngle } from '../../core/math';
import { VOID_HEIGHT, type GroundSurface } from '../track/Track';
import type { KartContext } from './context';
import { driftTurnRate, updateDrift } from './drift';
import type { Kart, KartInput } from './Kart';
import { applyBoost, cancelDrift, tickTimers } from './status';
import { TUNING as T } from './tuning';

const MAX_LAUNCH_SPEED = 13;
const TRICK_MIN_LAUNCH = 5;

/** 推進一輛車一個固定步長。 */
export const stepKart = (kart: Kart, input: KartInput, ctx: KartContext, dt: number): void => {
  tickTimers(kart, dt);
  if (kart.respawn > 0) {
    updateRespawn(kart, ctx, dt);
    return;
  }
  const surface = ctx.track.surfaceAt(kart.cursor);
  const controllable = !kart.stunned && !kart.falling;
  if (controllable) updateDrift(kart, input, ctx, dt);
  updateSteering(kart, input, surface, controllable, dt);
  updateSpeed(kart, input, surface, ctx, controllable, dt);
  integrate(kart, dt);
  if (kart.grounded) carryByFlow(kart, ctx, dt);
  ctx.track.updateCursor(kart.cursor, kart.x, kart.y, kart.z);
  resolveEdges(kart, ctx);
  updateVertical(kart, ctx, dt);
  if (kart.grounded && ctx.track.onBoostPad(kart.cursor) && kart.boostTime < T.padBoost * 0.6) {
    applyBoost(kart, 'pad', T.padBoost, ctx);
  }
};

/** 目前狀態下的極速。 */
export const maxSpeedOf = (kart: Kart, surface: GroundSurface, speedScale: number): number => {
  const base = T.topSpeed * speedScale * kart.speedStat * kart.paceScale * (1 + kart.coins * T.coinSpeed);
  if (kart.comet > 0) return base * T.cometSpeed;
  let scale = kart.prism > 0 ? T.prismSpeed : 1;
  if (kart.boostTime > 0) scale *= T.boostSpeed * kart.boostPower;
  else if (kart.driftDir !== 0) scale *= 1 - T.driftSpeedLoss;
  if (kart.shrink > 0) scale *= T.shrinkSpeed;
  const ignoresTerrain = kart.boostTime > 0 || kart.prism > 0 || !kart.grounded;
  if (!ignoresTerrain && surface === 'offroad') scale *= T.offroadSpeed;
  if (!ignoresTerrain && surface === 'dirt') scale *= T.dirtSpeed;
  return base * scale;
};

const updateSteering = (kart: Kart, input: KartInput, surface: GroundSurface, controllable: boolean, dt: number): void => {
  kart.steer = damp(kart.steer, controllable ? input.steer : 0, T.steerResponse, dt);
  const direction = kart.speed < -0.5 ? -1 : 1;
  const authority = clamp(Math.abs(kart.speed) / T.turnFullSpeed, 0, 1);
  const ratio = clamp(Math.abs(kart.speed) / T.topSpeed, 0, 1.4);
  const air = kart.grounded || kart.hopping ? 1 : 0.45;
  let rate: number;
  if (kart.driftDir !== 0) {
    rate = kart.driftDir * driftTurnRate(kart.steer * kart.driftDir);
  } else {
    rate = kart.steer * T.turnRate * (1 - ratio * T.highSpeedTurnLoss) * 1.12 * (1 + Math.max(0, ratio - 1) * T.overspeedTurnGain);
  }
  kart.yaw = wrapAngle(kart.yaw - rate * kart.handlingStat * authority * direction * air * dt);

  let grip: number = kart.driftDir !== 0 ? T.driftGrip : T.grip;
  if (surface === 'ice') grip = Math.min(grip, T.iceGrip * kart.handlingStat);
  if (!kart.grounded && !kart.hopping) grip *= 0.3;
  if (kart.comet > 0) grip = 20;
  if (kart.spinTime <= 0) kart.moveYaw = wrapAngle(dampAngle(kart.moveYaw, kart.yaw, grip, dt));
};

const updateSpeed = (
  kart: Kart, input: KartInput, surface: GroundSurface, ctx: KartContext, controllable: boolean, dt: number,
): void => {
  if (kart.falling) return;
  if (!controllable) {
    kart.speed = damp(kart.speed, 0, T.spinDecay, dt);
    return;
  }
  const max = maxSpeedOf(kart, surface, ctx.speedScale);
  const boosting = kart.boostTime > 0 || kart.comet > 0;
  if (boosting) {
    kart.speed = damp(kart.speed, max, T.boostAccel, dt);
  } else if (input.brake > 0.1 && input.throttle < 0.1) {
    if (kart.speed > 0) kart.speed = Math.max(0, kart.speed - T.brakeDecel * input.brake * dt);
    else kart.speed = Math.max(-T.reverseSpeed, kart.speed - T.reverseAccel * input.brake * dt);
  } else if (kart.speed > max) {
    kart.speed = damp(kart.speed, max, surface === 'offroad' ? T.offroadDecay : T.overspeedDecay, dt);
  } else if (input.throttle > 0.1) {
    // 目標略高於極速，讓車輛能在有限時間內真正達到極速
    const target = max * 1.08 * input.throttle;
    kart.speed = Math.min(Math.max(kart.speed, damp(kart.speed, target, T.accelRate * kart.accelStat, dt)), max);
  } else {
    kart.speed = damp(kart.speed, 0, T.coastDecay, dt);
  }
};

const integrate = (kart: Kart, dt: number): void => {
  kart.x += (Math.sin(kart.moveYaw) * kart.speed + kart.pushX) * dt;
  kart.z += (Math.cos(kart.moveYaw) * kart.speed + kart.pushZ) * dt;
  kart.pushX = damp(kart.pushX, 0, T.pushDecay, dt);
  kart.pushZ = damp(kart.pushZ, 0, T.pushDecay, dt);
};

/** 水流與輸送帶直接帶動車輛，不改變車速，因此離開後立刻恢復原本的速度。 */
const carryByFlow = (kart: Kart, { track }: KartContext, dt: number): void => {
  const { ribbon, index, s, lateral } = kart.cursor;
  const flow = track.flowAt(ribbon, s, lateral);
  if (flow === 0) return;
  kart.x += ribbon.tx[index] * flow * dt;
  kart.z += ribbon.tz[index] * flow * dt;
};

/** 護欄碰撞：把車輛推回界內，並依撞擊角度損失速度。 */
const resolveEdges = (kart: Kart, ctx: KartContext): void => {
  const { track } = ctx;
  const { cursor } = kart;
  const limit = track.limitAt(cursor) - T.radius * 0.7;
  const over = Math.abs(cursor.lateral) - limit;
  if (over <= 0 || kart.falling) return;
  if (track.isEdgeOpen(cursor)) return;

  const side = Math.sign(cursor.lateral);
  const { ribbon, index } = cursor;
  const tx = ribbon.tx[index];
  const tz = ribbon.tz[index];
  // 指向賽道內側的法線
  const nx = tz * side;
  const nz = -tx * side;
  kart.x += nx * over;
  kart.z += nz * over;

  const dirX = Math.sin(kart.moveYaw);
  const dirZ = Math.cos(kart.moveYaw);
  const into = -(dirX * nx + dirZ * nz) * Math.sign(kart.speed || 1);
  if (into > 0.02) {
    const impact = into * Math.abs(kart.speed);
    const along = dirX * tx + dirZ * tz >= 0 ? 1 : -1;
    const wallYaw = Math.atan2(tx * along, tz * along);
    kart.moveYaw = wallYaw;
    kart.yaw = wrapAngle(kart.yaw + wrapAngle(wallYaw - kart.yaw) * 0.35);
    kart.speed *= 1 - T.wallSpeedLoss * into * into;
    kart.pushX += nx * impact * T.wallBounce;
    kart.pushZ += nz * impact * T.wallBounce;
    if (into > 0.45) cancelDrift(kart);
    if (impact > 2.5) ctx.events.emit({ type: 'wallHit', kart: kart.id, intensity: clamp(impact / 20, 0, 1) });
  }
  track.updateCursor(cursor, kart.x, kart.y, kart.z);
};

/** 平地上一次甩尾小跳的滯空時間。 */
const HOP_DURATION = (2 * T.hopVelocity) / T.gravity;

const updateVertical = (kart: Kart, ctx: KartContext, dt: number): void => {
  const { track } = ctx;
  const { cursor } = kart;
  const ground = track.groundHeight(cursor);
  // 甩尾小跳維持一般重力，否則起甩會慢半拍；超過小跳時間代表已衝出路面，改用該路段的重力
  const gravity = kart.hopping && kart.airTime < HOP_DURATION ? T.gravity : T.gravity * track.gravityAt(cursor);

  if (kart.grounded) {
    const ballistic = kart.y + kart.vy * dt - 0.5 * gravity * dt * dt;
    if (ballistic > ground + T.groundSnap) {
      kart.grounded = false;
      kart.trickReady = kart.vy > TRICK_MIN_LAUNCH;
      kart.tricked = false;
      kart.y = ballistic;
    } else {
      kart.vy = clamp((ground - kart.y) / dt, -MAX_LAUNCH_SPEED, MAX_LAUNCH_SPEED);
      kart.y = ground;
    }
  } else {
    kart.airTime += dt;
    kart.vy -= gravity * dt;
    kart.y += kart.vy * dt;
    const sunkBelow = kart.y < track.surfaceHeight(cursor) - 1.5;
    if (!kart.falling && sunkBelow && ground === VOID_HEIGHT) kart.falling = true;
    if (!kart.falling && ground !== VOID_HEIGHT && kart.y <= ground) land(kart, ground, ctx);
  }

  if (!kart.grounded && kart.y < track.surfaceHeight(cursor) - T.fallDepth) startRespawn(kart, ctx);

  const forward = Math.max(8, Math.abs(kart.speed));
  kart.pitch = damp(kart.pitch, clamp(Math.atan2(kart.hopping ? 0 : kart.vy, forward), -0.6, 0.6), 10, dt);
  const bank = cursor.ribbon.value(cursor.ribbon.bank, cursor.index, cursor.u);
  kart.roll = damp(kart.roll, kart.grounded ? Math.atan(bank) : 0, 8, dt);
};

const land = (kart: Kart, ground: number, ctx: KartContext): void => {
  const impact = -kart.vy;
  kart.y = ground;
  kart.vy = 0;
  kart.grounded = true;
  kart.hopping = false;
  if (kart.airTime > 0.12) ctx.events.emit({ type: 'land', kart: kart.id, impact: clamp(impact / 14, 0, 1) });
  if (kart.tricked) applyBoost(kart, 'trick', T.trickBoost, ctx);
  kart.airTime = 0;
  kart.trickReady = false;
  kart.tricked = false;
};

const startRespawn = (kart: Kart, ctx: KartContext): void => {
  const { track } = ctx;
  const s = track.safeRespawnS(kart.cursor.mainS);
  const point = { x: 0, y: 0, z: 0 };
  track.main.pointAt(s, 0, point);
  const { coins } = kart;
  cancelDrift(kart);
  kart.place(point.x, point.y + T.respawnHeight, point.z, track.main.yawAt(s));
  track.copyCursor(track.createCursor(point.x, point.z), kart.cursor);
  kart.cursor.index = track.main.indexAt(s);
  track.updateCursor(kart.cursor, point.x, point.y, point.z);
  kart.speed = 0;
  kart.vy = 0;
  kart.pushX = 0;
  kart.pushZ = 0;
  kart.falling = false;
  kart.trickReady = false;
  kart.tricked = false;
  kart.boostTime = 0;
  kart.comet = 0;
  kart.coins = Math.max(0, coins - T.coinsLostOnFall);
  kart.respawn = T.respawnTime;
  ctx.events.emit({ type: 'fall', kart: kart.id });
};

const updateRespawn = (kart: Kart, ctx: KartContext, dt: number): void => {
  kart.respawn = Math.max(0, kart.respawn - dt);
  const ground = ctx.track.surfaceHeight(kart.cursor);
  kart.y = ground + T.respawnHeight * clamp(kart.respawn / T.respawnTime, 0, 1);
  kart.pitch = 0;
  if (kart.respawn > 0) return;
  kart.y = ground;
  kart.grounded = true;
  kart.airTime = 0;
  kart.invulnerable = 1.5;
  ctx.events.emit({ type: 'respawn', kart: kart.id });
};
