import { lerp, smoothstep } from '../../core/math';

interface PlanePoint {
  readonly x: number;
  readonly z: number;
}

/** 完全擋住視線時保留的不透明度，仍看得出那裡有車。 */
export const FADED_OPACITY = 0.25;
/** 比玩家更靠近鏡頭多少公尺開始淡出、多少公尺完全淡出。 */
const LEAD_START = 1.4;
const LEAD_FULL = 2.8;
/** 視線走廊的半寬，以及走廊外側的過渡寬度。 */
const CORRIDOR = 1.3;
const CORRIDOR_EDGE = 1.3;
/** 車尾越過鏡頭後恢復顯示的距離。 */
const BEHIND = 2.5;

/** 對手車擋在鏡頭與玩家之間時應有的不透明度；以俯視平面計算。 */
export const occlusionOpacity = (camera: PlanePoint, player: PlanePoint, kart: PlanePoint): number => {
  const dx = player.x - camera.x;
  const dz = player.z - camera.z;
  const reach = Math.hypot(dx, dz);
  if (reach < 0.01) return 1;
  const along = ((kart.x - camera.x) * dx + (kart.z - camera.z) * dz) / reach;
  const lateral = Math.abs((kart.x - camera.x) * dz - (kart.z - camera.z) * dx) / reach;
  const nearer = smoothstep(LEAD_START, LEAD_FULL, reach - along);
  const passing = smoothstep(-BEHIND, -BEHIND / 2, along);
  const inside = 1 - smoothstep(CORRIDOR, CORRIDOR + CORRIDOR_EDGE, lateral);
  return lerp(1, FADED_OPACITY, nearer * passing * inside);
};
