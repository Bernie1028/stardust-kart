export type QualityId = 'low' | 'medium' | 'high';

export interface QualityPreset {
  readonly name: string;
  readonly maxPixelRatio: number;
  readonly msaa: number;
  readonly shadowMap: number;
  /** 植被與裝飾密度 */
  readonly density: number;
  readonly bloom: boolean;
  /** 加速模糊的取樣數；0 代表只顯示速度線。 */
  readonly blurSamples: number;
  /** 體積光的取樣數；0 代表關閉體積光與遠景柔焦。 */
  readonly airSamples: number;
  readonly particles: number;
}

export const QUALITY: Readonly<Record<QualityId, QualityPreset>> = {
  low:    { name: '低', maxPixelRatio: 1,   msaa: 0, shadowMap: 1024, density: 0.35, bloom: true, blurSamples: 0,  airSamples: 0,  particles: 900 },
  medium: { name: '中', maxPixelRatio: 1.5, msaa: 2, shadowMap: 2048, density: 0.7,  bloom: true, blurSamples: 8,  airSamples: 6,  particles: 1800 },
  high:   { name: '高', maxPixelRatio: 2,   msaa: 4, shadowMap: 2048, density: 1,    bloom: true, blurSamples: 12, airSamples: 10, particles: 3000 },
};
