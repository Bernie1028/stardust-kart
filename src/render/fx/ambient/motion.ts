import { Vector3, Vector4 } from 'three';

/** 最多追蹤幾輛車的氣流；與一場比賽的車數相同。 */
export const WAKE_COUNT = 8;
/** 氣流尾跡落後車輛的時間（秒）。 */
const WAKE_LAG = 0.4;
const FULL_WAKE_SPEED = 32;
/** 超過此速度多半是鏡頭切換，不應拉出長條。 */
const MAX_CAMERA_SPEED = 80;

const FAR_AWAY = -1e4;
const slots = (): Vector4[] => Array.from({ length: WAKE_COUNT }, () => new Vector4(0, FAR_AWAY, 0, 0));

/** 環境粒子共用的即時參數。w 為氣流強度。 */
export const ambientUniforms = {
  uWakeFrom: { value: slots() },
  uWakeTo: { value: slots() },
  uCameraVelocity: { value: new Vector3() },
};

export interface WakeSource {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly speed: number;
}

const lastCamera = new Vector3();

/** 新比賽開始時清除上一場的氣流。 */
export const resetAmbientMotion = (): void => {
  for (const list of [ambientUniforms.uWakeFrom.value, ambientUniforms.uWakeTo.value]) list.forEach((v) => v.set(0, FAR_AWAY, 0, 0));
  ambientUniforms.uCameraVelocity.value.set(0, 0, 0);
};

/** 每幀更新車輛氣流與鏡頭速度；dt 為 0（暫停）時不變動。 */
export const updateAmbientMotion = (camera: Vector3, sources: readonly WakeSource[], dt: number): void => {
  if (dt <= 0) return;
  const { uWakeFrom, uWakeTo, uCameraVelocity } = ambientUniforms;
  const velocity = uCameraVelocity.value.copy(camera).sub(lastCamera).divideScalar(dt);
  if (velocity.length() > MAX_CAMERA_SPEED) velocity.set(0, 0, 0);
  lastCamera.copy(camera);
  const follow = 1 - Math.exp(-dt / WAKE_LAG);
  sources.slice(0, WAKE_COUNT).forEach(({ x, y, z, speed }, i) => {
    const to = uWakeTo.value[i];
    const from = uWakeFrom.value[i];
    const fresh = to.y === FAR_AWAY;
    to.set(x, y + 0.6, z, Math.min(1, Math.abs(speed) / FULL_WAKE_SPEED));
    if (fresh) from.copy(to);
    else from.lerp(to, follow);
  });
};
