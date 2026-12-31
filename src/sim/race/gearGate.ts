import { clamp, mod } from '../../core/math';
import type { Kart } from '../kart/Kart';
import { cancelDrift } from '../kart/status';
import { TUNING } from '../kart/tuning';
import type { Track } from '../track/Track';
import type { RaceWorld } from './RaceWorld';

/** 立在斷口中央的巨大齒輪，車輛由跳台起飛後從窗口穿過；撞上實心部分會彈回並掉進斷口。轉角只由比賽時間決定，因此重播與幽靈車一致。 */
export interface GearGate {
  readonly s: number;
  /** 相鄰兩個窗口經過同一位置的間隔（秒）。 */
  readonly period: number;
  readonly phase: number;
  /** 1 代表窗口往右掃過路面。 */
  readonly turn: 1 | -1;
  /** 判定基準點，比路面高 LIFT；軸心在正下方 GEAR_DEPTH 公尺。 */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** 由決定起跳的位置到齒輪的距離；過了之後只能全速起跳，不能再等待。 */
  readonly runUp: number;
  /** 路面前進方向。 */
  readonly fx: number;
  readonly fz: number;
}

export const GEAR_WINDOWS = 3;
export const GEAR_DEPTH = 24;
export const GEAR_HALF_THICKNESS = 1.2;
const SECTOR = (Math.PI * 2) / GEAR_WINDOWS;
/** 每個窗口的張角；其餘為實心，寬度略大於路面，因此會有完全擋住的瞬間。 */
export const GEAR_OPENING = SECTOR * 0.54;
/** 物體單步移動的上限，再加上齒輪厚度；離平面更遠的不可能在這一步撞上。 */
const MAX_STEP = 4;
/** 齒輪抬高，讓窗口涵蓋整段飛行高度。 */
const LIFT = 3;
/** 決定起跳的位置在跳台前多遠；加速板要設在這段距離內，停下等待的車才有足夠車速。 */
export const DECISION_DISTANCE = 16;
const KART_HALF_WIDTH = 0.8;
/** 撞擊後往回彈的車速比例。 */
const REBOUND = 0.4;
const FULL_IMPACT = 22;
/** 撞上後在空中輕推齒面不算另一次撞擊。 */
const MIN_IMPACT = 8;

export const createGearGates = ({ def, main, ramps, length }: Track): GearGate[] =>
  (def.gearGates ?? []).map(({ at, period, phase, turn }) => {
    const s = main.distanceAt(at);
    const yaw = main.yawAt(s);
    const p = { x: 0, y: 0, z: 0 };
    main.pointAt(s, 0, p);
    const takeoffs = ramps.filter((ramp) => ramp.ribbon === main).map((ramp) => mod(s - ramp.s, length));
    return { s, period, phase, turn, ...p, y: p.y + LIFT, runUp: Math.min(...takeoffs) + DECISION_DISTANCE, fx: Math.sin(yaw), fz: Math.cos(yaw) };
  });

/** 齒輪轉角（弧度）；0 代表有一個窗口正對路面中央。 */
export const gearAngle = ({ period, phase, turn }: GearGate, time: number): number => turn * (time / period + phase) * SECTOR;

/** 在橫向 lateral、相對基準點高度 height 處是否會撞上實心部分。 */
export const isGearSolid = (gear: GearGate, time: number, lateral: number, height = 0): boolean => {
  const reach = GEAR_DEPTH + height;
  const offset = mod(Math.atan2(lateral, reach) - gearAngle(gear, time) + SECTOR / 2, SECTOR) - SECTOR / 2;
  return Math.abs(offset) > GEAR_OPENING / 2 - KART_HALF_WIDTH / Math.hypot(lateral, reach);
};

/** 由 from 移動到 to 的小型物體是否撞上實心部分；撞上時回傳它原本所在的一側，否則為 0。 */
export const gearHitSide = (gear: GearGate, time: number, from: { x: number; z: number }, to: { x: number; y: number; z: number }): number => {
  const alongOf = (p: { x: number; z: number }): number => (p.x - gear.x) * gear.fx + (p.z - gear.z) * gear.fz;
  const side = alongOf(from) < 0 ? -1 : 1;
  if (side * alongOf(to) >= GEAR_HALF_THICKNESS) return 0;
  const lateral = (to.z - gear.z) * gear.fx - (to.x - gear.x) * gear.fz;
  // 齒輪所在路段以外的平面延伸處沒有東西可撞
  if (Math.abs(lateral) > GEAR_DEPTH || Math.abs(alongOf(from)) > MAX_STEP) return 0;
  return isGearSolid(gear, time, lateral, to.y - gear.y) ? side : 0;
};

/** 把車輛擋在原本那一側並彈開。 */
const block = (kart: Kart, gear: GearGate, along: number, side: number, world: RaceWorld): void => {
  const { fx, fz } = gear;
  const push = side * (GEAR_HALF_THICKNESS + TUNING.radius) - along;
  kart.x += fx * push;
  kart.z += fz * push;
  world.track.updateCursor(kart.cursor, kart.x, kart.y, kart.z);
  const impact = -side * (Math.sin(kart.moveYaw) * fx + Math.cos(kart.moveYaw) * fz) * kart.speed;
  if (impact <= 0) return;
  cancelDrift(kart);
  kart.boostTime = 0;
  kart.speed *= -REBOUND;
  if (impact > MIN_IMPACT) world.events.emit({ type: 'wallHit', kart: kart.id, intensity: clamp(impact / FULL_IMPACT, 0, 1) });
};

/** 車輛移動後檢查。彗星衝刺是自動駕駛的無敵狀態，直接穿過。 */
export const updateGearGates = (world: RaceWorld): void => {
  for (const gear of world.gearGates) {
    for (const kart of world.karts) {
      if (kart.comet > 0 || kart.respawn > 0 || kart.falling || kart.cursor.ribbon !== world.track.main) continue;
      const [dx, dz] = [kart.x - gear.x, kart.z - gear.z];
      const along = dx * gear.fx + dz * gear.fz;
      // 右方為 (-fz, fx)
      const lateral = dz * gear.fx - dx * gear.fz;
      if (Math.abs(along) >= GEAR_HALF_THICKNESS + TUNING.radius || Math.abs(lateral) > GEAR_DEPTH) continue;
      if (!isGearSolid(gear, world.time, lateral, kart.y - gear.y)) continue;
      const before = (kart.prevX - gear.x) * gear.fx + (kart.prevZ - gear.z) * gear.fz;
      block(kart, gear, along, before < 0 ? -1 : 1, world);
    }
  }
};
