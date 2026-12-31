import { Vector3, type Mesh, type Texture } from 'three';
import { Rng } from '../../core/Rng';
import { createAmbientParticles, type Emitter } from '../fx/ambient/ambientParticles';
import { createGroundDrift } from '../fx/ambient/groundDrift';
import { skippingGrains } from '../fx/ambient/weather';
import { createNoiseNormalTexture } from '../textures';
import type { SceneryContext } from './scatter';

/** 減少動態效果時保留的粒子比例。 */
const CALM_SHARE = 0.3;
/** 沙粒發射點的間距（公尺）與每點數量。 */
const GRAIN_SPACING = 3;
const GRAINS = 5;

/** 依畫質與減少動態效果設定調整後的粒子數量。 */
export const particleShare = ({ quality, calm }: Pick<SceneryContext, 'quality' | 'calm'>): number => quality.density * (calm ? CALM_SHARE : 1);

export const createWeatherNoise = (): Texture => createNoiseNormalTexture(3, [4, 8, 16, 32], 22);

export interface DriftStretch {
  /** 起訖位置（控制點編號）。 */
  readonly from: number;
  readonly to: number;
  readonly color: string;
  readonly lit: string;
  /** 顆粒顏色（著色器用的線性 RGB）。 */
  readonly grain: string;
  readonly opacity: number;
}

/** 顆粒的發射點：散布在路面上，含路肩。 */
export const grainEmitters = ({ track }: Pick<SceneryContext, 'track'>, { from, to }: Pick<DriftStretch, 'from' | 'to'>, wind: Vector3): Emitter[] => {
  const { main } = track;
  const rng = new Rng(Math.round(from * 100) + 5);
  const start = main.distanceAt(from);
  const span = main.distanceAt(to) - start;
  return Array.from({ length: Math.floor(span / GRAIN_SPACING) }, (_, i) => {
    const s = start + (i + rng.next()) * GRAIN_SPACING;
    const at = new Vector3();
    main.pointAt(s, rng.range(-1, 1) * (main.hw[main.indexAt(s)] + main.shoulder - 1), at);
    return { at, direction: wind };
  });
};

/** 貼地流動的風沙或吹雪，加上跳躍的顆粒。減少動態效果時整段不出現。 */
export const addGroundDrift = (ctx: SceneryContext, noise: Texture, wind: Vector3, stretches: readonly DriftStretch[]): void => {
  if (ctx.calm) return;
  const { track, theme, quality } = ctx;
  const layers = quality.density >= 1 ? 3 : quality.density > 0.5 ? 2 : 1;
  const meshes: Mesh[] = stretches.flatMap((stretch) => [
    createGroundDrift({ ...stretch, track, layers, wind, noise }),
    createAmbientParticles({ style: skippingGrains(stretch.grain), theme, count: GRAINS * quality.density, emitters: grainEmitters(ctx, stretch, wind) }),
  ]);
  ctx.group.add(...meshes);
};
