import { Color } from 'three';
import { lerp } from '../../core/math';
import { onImpact, type ImpactEvent } from '../../sim/impacts';
import type { Kart } from '../../sim/kart/Kart';
import type { RaceWorld } from '../../sim/race/RaceWorld';
import type { CameraRig } from '../CameraRig';
import { bumpPush, massFactor, wallPush, type Direction } from '../kart/ImpactSway';
import type { KartView } from '../kart/KartView';
import type { Particles } from './Particles';

const WALL_SPARK = new Color(3.2, 1.7, 0.3);
const BUMP_SPARK = new Color(2.3, 2.1, 1.7);
/** 車子中心到車側與車頭的距離，火花從這裡噴出。 */
const SIDE_REACH = 0.8;
const NOSE_REACH = 1.4;

interface ImpactTargets {
  readonly world: RaceWorld;
  readonly views: readonly KartView[];
  readonly particles: Particles;
  readonly camera: CameraRig;
  readonly calm: boolean;
}

interface Sparks {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** 接觸物的行進速度，火花跟著往前飛才不會瞬間落在車後。 */
  readonly drift: Direction;
  /** 垂直於接觸面的方向。 */
  readonly normal: Direction;
  /** 沿 normal 離開的程度；兩車互撞時為 0，不偏向任何一方。 */
  readonly away: number;
  readonly color: Color;
  readonly count: number;
}

const velocityOf = ({ moveYaw, speed }: Kart): Direction => ({ x: Math.sin(moveYaw) * speed, z: Math.cos(moveYaw) * speed });

/** 沿接觸面往兩側噴出，並略為離開接觸面。 */
const emitSparks = (particles: Particles, { x, y, z, drift, normal, away, color, count }: Sparks): void => {
  // 接觸瞬間的亮點，讓玩家一眼看出撞在哪裡
  particles.emitGlow({ x, y, z, vx: drift.x, vz: drift.z, life: 0.1, size: 0.4 + count * 0.03, color, alpha: 0.5 });
  for (let i = 0; i < count; i++) {
    const along = (Math.random() - 0.5) * 14;
    const out = away * (1 + Math.random() * 3);
    const carry = 0.4 + Math.random() * 0.4;
    particles.emitGlow({
      x, y, z,
      vx: drift.x * carry - normal.z * along + normal.x * out,
      vy: 2 + Math.random() * 5,
      vz: drift.z * carry + normal.x * along + normal.z * out,
      life: 0.25 + Math.random() * 0.3, size: 0.17, grow: 0.3, color, gravity: 13, drag: 1.2, stretch: 0.22,
    });
  }
};

/** 碰撞的車身晃動、接觸點火花與鏡頭震動。回傳取消訂閱函式。 */
export const bindImpactEffects = ({ world, views, particles, camera, calm }: ImpactTargets): (() => void) => {
  const shakeFor = (involved: readonly Kart[], amount: number): void => {
    if (!calm && involved.some((kart) => kart.isPlayer)) camera.shake(amount);
  };

  const onWall = ({ kart: id, intensity }: Extract<ImpactEvent, { type: 'wallHit' }>): void => {
    const kart = world.karts[id];
    const push = wallPush(kart);
    const facing = Math.abs(push.x * Math.sin(kart.yaw) + push.z * Math.cos(kart.yaw));
    const reach = lerp(SIDE_REACH, NOSE_REACH, facing);
    views[id].impact(push, intensity, massFactor(kart.mass, 1));
    shakeFor([kart], 0.15 + intensity * 0.4);
    emitSparks(particles, {
      x: kart.x - push.x * reach, y: kart.y + 0.35, z: kart.z - push.z * reach,
      drift: velocityOf(kart), normal: push, away: 1, color: WALL_SPARK, count: Math.round(5 + intensity * 14),
    });
  };

  const onBump = ({ a: idA, b: idB, intensity }: Extract<ImpactEvent, { type: 'bump' }>): void => {
    const a = world.karts[idA];
    const b = world.karts[idB];
    const push = bumpPush(a, b);
    views[idA].impact({ x: -push.x, z: -push.z }, intensity, massFactor(a.mass, b.mass));
    views[idB].impact(push, intensity, massFactor(b.mass, a.mass));
    shakeFor([a, b], 0.12 + intensity * 0.3);
    const [va, vb] = [velocityOf(a), velocityOf(b)];
    emitSparks(particles, {
      x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + 0.7, z: (a.z + b.z) / 2,
      drift: { x: (va.x + vb.x) / 2, z: (va.z + vb.z) / 2 }, normal: push, away: 0, color: BUMP_SPARK, count: Math.round(2 + intensity * 12),
    });
  };

  return onImpact(world, (event) => (event.type === 'wallHit' ? onWall(event) : onBump(event)));
};
