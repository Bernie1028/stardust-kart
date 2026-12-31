import { clamp, damp, wrapAngle } from '../../../core/math';
import { TUNING as T } from '../../kart/tuning';
import { hitKart } from '../../kart/status';
import type { Kart } from '../../kart/Kart';
import type { RaceWorld } from '../../race/RaceWorld';
import { gearHitSide } from '../../race/gearGate';
import { isSameLevel } from '../../track/level';
import { VOID_HEIGHT } from '../../track/Track';
import type { Entity } from '../entities';
import type { EntityBehavior, ItemBehavior } from '../types';

const HOVER = 0.6;
/** 飛射道具碰撞動物時的半徑。 */
const PROJECTILE_RADIUS = 0.6;
const DISC_SPEED = 50;
const DISC_BOUNCES = 5;
const SEEKER_SPEED = 47;
const SEEKER_LOCK_RANGE = 24;
const SEEKER_LOOKAHEAD = 12;
const BOMB_RADIUS = 7.5;
const BOMB_FUSE = 1.4;

/** 投射物貼著地面前進；離開路面則掉落消失。 */
const followGround = (e: Entity, world: RaceWorld, dt: number): void => {
  const ground = world.track.groundHeight(e.cursor);
  if (ground === VOID_HEIGHT) {
    e.vy -= T.gravity * dt;
    e.y += e.vy * dt;
    if (e.y < world.track.surfaceHeight(e.cursor) - T.fallDepth) e.dead = true;
    return;
  }
  e.vy = 0;
  e.y = damp(e.y, ground + HOVER, 18, dt);
};

const move = (e: Entity, world: RaceWorld, dt: number): void => {
  e.x += e.vx * dt;
  e.z += e.vz * dt;
  world.track.updateCursor(e.cursor, e.x, e.y, e.z);
};

/** 對護欄反彈；回傳是否碰撞。 */
const bounceOffWalls = (e: Entity, world: RaceWorld): boolean => {
  const { cursor } = e;
  const over = Math.abs(cursor.lateral) - (world.track.limitAt(cursor) - 0.5);
  if (over <= 0 || world.track.isEdgeOpen(cursor)) return false;
  const side = Math.sign(cursor.lateral);
  const nx = cursor.ribbon.tz[cursor.index] * side;
  const nz = -cursor.ribbon.tx[cursor.index] * side;
  e.x += nx * over;
  e.z += nz * over;
  const into = e.vx * nx + e.vz * nz;
  if (into < 0) {
    e.vx -= 2 * into * nx;
    e.vz -= 2 * into * nz;
  }
  return true;
};

/** 被橫切路面的齒輪實心部分彈回；回傳是否碰撞。 */
const bounceOffGears = (e: Entity, world: RaceWorld): boolean => {
  if (e.cursor.ribbon !== world.track.main) return false;
  for (const gear of world.gearGates) {
    const side = gearHitSide(gear, world.time, { x: e.prevX, z: e.prevZ }, e);
    if (side === 0) continue;
    const into = side * (e.vx * gear.fx + e.vz * gear.fz);
    if (into < 0) {
      e.vx -= 2 * into * side * gear.fx;
      e.vz -= 2 * into * side * gear.fz;
    }
    e.x = e.prevX;
    e.z = e.prevZ;
    world.track.updateCursor(e.cursor, e.x, e.y, e.z);
    return true;
  }
  return false;
};

/** 打到動物就消失；回傳是否打到。 */
const hitAnimal = (e: Entity, world: RaceWorld): boolean => {
  // 緊貼著動物發射時，生成的位置就已經碰到
  const isSpawnedInside = e.age === 0 && world.animals.strike({ x: e.prevX, y: e.prevY, z: e.prevZ }, PROJECTILE_RADIUS, world);
  if (!isSpawnedInside && !world.animals.strike(e, PROJECTILE_RADIUS, world)) return false;
  e.dead = true;
  return true;
};

const throwForward = (kart: Kart, world: RaceWorld, kind: 'disc' | 'seeker', speed: number, back: boolean): Entity => {
  const dir = back ? -1 : 1;
  const sin = Math.sin(kart.yaw) * dir;
  const cos = Math.cos(kart.yaw) * dir;
  const entity = world.spawnEntity(kind, kart, kart.x + sin * 2.6, kart.y + HOVER, kart.z + cos * 2.6);
  entity.vx = sin * speed;
  entity.vz = cos * speed;
  return entity;
};

const aimsAt = (from: Kart, to: Kart | null, tolerance: number): boolean =>
  to !== null && isSameLevel(from, to) && Math.abs(wrapAngle(Math.atan2(to.x - from.x, to.z - from.z) - from.yaw)) < tolerance;

export const discItem: ItemBehavior = {
  use: (kart, world, aimBack) => {
    throwForward(kart, world, 'disc', DISC_SPEED, aimBack).life = 7;
  },
  aiDecision: (kart, world) => {
    if (aimsAt(kart, world.kartAhead(kart, 30), 0.1)) return 'use';
    return world.kartBehind(kart, 10) && world.rng.chance(0.03) ? 'useBack' : 'hold';
  },
};

export const discEntity: EntityBehavior = {
  radius: 0.9,
  update: (e, world, dt) => {
    move(e, world, dt);
    if (hitAnimal(e, world)) return;
    if (bounceOffWalls(e, world) || bounceOffGears(e, world)) {
      e.bounces++;
      world.events.emit({ type: 'bounce', x: e.x, y: e.y, z: e.z });
      if (e.bounces > DISC_BOUNCES) e.dead = true;
    }
    followGround(e, world, dt);
  },
  onTouch: (e, kart, world) => {
    hitKart(kart, e.owner, 'disc', world);
    e.dead = true;
  },
};

export const seekerItem: ItemBehavior = {
  use: (kart, world, aimBack) => {
    const entity = throwForward(kart, world, 'seeker', SEEKER_SPEED, aimBack);
    entity.life = 9;
    const target = world.karts.find((other) => other.rank === kart.rank - 1 && !other.finished);
    entity.target = target && !aimBack ? target.id : -1;
  },
  aiDecision: (kart, world) => (kart.rank > 1 && world.kartAhead(kart, 70) ? 'use' : 'hold'),
};

const aim = { x: 0, y: 0, z: 0 };

export const seekerEntity: EntityBehavior = {
  radius: 0.9,
  update: (e, world, dt) => {
    const target = e.target >= 0 ? world.karts[e.target] : null;
    if (target) steerSeeker(e, target, world, dt);
    move(e, world, dt);
    if (hitAnimal(e, world)) return;
    if (bounceOffWalls(e, world) && !target) e.dead = true;
    if (bounceOffGears(e, world)) e.dead = true;
    followGround(e, world, dt);
  },
  onTouch: discTouch('seeker'),
};

function discTouch(cause: 'seeker'): EntityBehavior['onTouch'] {
  return (e, kart, world) => {
    hitKart(kart, e.owner, cause, world);
    e.dead = true;
  };
}

/** 目標在正上方或正下方的另一層時，飛到那一層繼續追；不在那條路的範圍內就先沿原路前進。 */
const flyToLevelOf = (e: Entity, target: Kart, world: RaceWorld): void => {
  const { track } = world;
  const cursor = { ...target.cursor };
  track.updateCursor(cursor, e.x, target.y, e.z);
  const ground = track.groundHeight(cursor);
  if (cursor.ribbon !== target.cursor.ribbon || ground === VOID_HEIGHT) return;
  track.copyCursor(cursor, e.cursor);
  e.y = ground + HOVER;
};

/** 遠距離沿賽道中線飛行，靠近後直接鎖定目標。 */
const steerSeeker = (e: Entity, target: Kart, world: RaceWorld, dt: number): void => {
  const distance = Math.hypot(target.x - e.x, target.z - e.z);
  const near = distance < SEEKER_LOCK_RANGE;
  if (near && !isSameLevel(e, target)) flyToLevelOf(e, target, world);
  if (near && isSameLevel(e, target)) {
    aim.x = target.x;
    aim.z = target.z;
  } else {
    e.cursor.ribbon.pointAt(e.cursor.s + SEEKER_LOOKAHEAD, 0, aim);
  }
  const heading = Math.atan2(e.vx, e.vz);
  const wanted = Math.atan2(aim.x - e.x, aim.z - e.z);
  const next = heading + clamp(wrapAngle(wanted - heading), -4.2 * dt, 4.2 * dt);
  e.vx = Math.sin(next) * SEEKER_SPEED * world.speedScale;
  e.vz = Math.cos(next) * SEEKER_SPEED * world.speedScale;
};

export const slimeItem: ItemBehavior = {
  use: (kart, world) => {
    const entity = world.spawnEntity('slime', kart, kart.x - Math.sin(kart.yaw) * 2.8, kart.y, kart.z - Math.cos(kart.yaw) * 2.8);
    entity.life = 45;
  },
  aiDecision: (kart, world) => {
    if (world.kartBehind(kart, 14)) return 'use';
    return world.rng.chance(0.006) ? 'use' : 'hold';
  },
};

export const slimeEntity: EntityBehavior = {
  radius: 1.15,
  update: (e, world, dt) => {
    const ground = world.track.groundHeight(e.cursor);
    if (ground === VOID_HEIGHT) e.dead = true;
    else e.y = damp(e.y, ground, 12, dt);
  },
  onTouch: (e, kart, world) => {
    hitKart(kart, e.owner, 'slime', world);
    e.dead = true;
  },
};

export const bombItem: ItemBehavior = {
  use: (kart, world, aimBack) => {
    const dir = aimBack ? -1 : 1;
    const sin = Math.sin(kart.yaw) * dir;
    const cos = Math.cos(kart.yaw) * dir;
    const entity = world.spawnEntity('bomb', kart, kart.x + sin * 2.6, kart.y + 1.4, kart.z + cos * 2.6);
    const carried = aimBack ? -4 : Math.max(0, kart.speed);
    entity.vx = sin * (carried + 17);
    entity.vz = cos * (carried + 17);
    entity.vy = 8;
    entity.grounded = false;
    entity.life = 6;
  },
  aiDecision: (kart, world) => {
    const target = world.kartAhead(kart, 26);
    return target && aimsAt(kart, target, 0.18) ? 'use' : 'hold';
  },
};

const explode = (e: Entity, world: RaceWorld): void => {
  e.dead = true;
  world.events.emit({ type: 'explosion', x: e.x, y: e.y, z: e.z, radius: BOMB_RADIUS });
  world.animals.strike(e, BOMB_RADIUS, world);
  for (const kart of world.karts) {
    const inRange = Math.hypot(kart.x - e.x, kart.y - e.y, kart.z - e.z) < BOMB_RADIUS;
    if (inRange) hitKart(kart, e.owner, 'bomb', world);
  }
};

export const bombEntity: EntityBehavior = {
  radius: 1.2,
  update: (e, world, dt) => {
    e.vx = damp(e.vx, 0, e.grounded ? 3.5 : 0.3, dt);
    e.vz = damp(e.vz, 0, e.grounded ? 3.5 : 0.3, dt);
    move(e, world, dt);
    bounceOffWalls(e, world);
    bounceOffGears(e, world);
    e.vy -= T.gravity * dt;
    e.y += e.vy * dt;
    const ground = world.track.groundHeight(e.cursor);
    if (ground !== VOID_HEIGHT && e.y <= ground + 0.7) {
      if (!e.grounded) e.life = Math.min(e.life, e.age + BOMB_FUSE);
      e.grounded = true;
      e.y = ground + 0.7;
      e.vy = Math.abs(e.vy) > 5 ? -e.vy * 0.3 : 0;
    }
    if (e.age + dt >= e.life || world.animals.isStruckBy(e, PROJECTILE_RADIUS)) explode(e, world);
    if (e.y < world.track.surfaceHeight(e.cursor) - T.fallDepth) e.dead = true;
  },
  onTouch: (e, _kart, world) => explode(e, world),
};
