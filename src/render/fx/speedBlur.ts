import { clamp } from '../../core/math';
import type { BoostKind } from '../../sim/events';
import { TUNING } from '../../sim/kart/tuning';

/** 各種加速的畫面強度（0 到 1）。頻繁發生的加速較弱，避免長時間干擾視線。 */
export const BLUR_BY_BOOST: Readonly<Record<BoostKind, number>> = {
  draft: 0.4, drift: 0.65, trick: 0.65, pad: 0.8, start: 0.9, item: 1,
};
export const CRUISE_BLUR_LIMIT = 0.3;
const CRUISE_START = 0.92;
const CRUISE_GAIN = 0.8;

/** 依目前的加速種類與車速決定速度模糊強度；沒有加速時 kind 為 null。 */
export const speedBlur = (kind: BoostKind | null, speed: number): number =>
  kind ? BLUR_BY_BOOST[kind] : clamp((speed / TUNING.topSpeed - CRUISE_START) * CRUISE_GAIN, 0, CRUISE_BLUR_LIMIT);

/** 加速尚未結束又觸發另一種時，保留較強的一種。 */
export const strongerBoost = (current: BoostKind | null, next: BoostKind): BoostKind =>
  current && BLUR_BY_BOOST[current] > BLUR_BY_BOOST[next] ? current : next;
