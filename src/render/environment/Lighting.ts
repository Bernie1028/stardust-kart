import { Color, DirectionalLight, Fog, HemisphereLight, type Scene, type Vector3 } from 'three';
import type { ThemeDef } from '../../data/types';
import type { QualityPreset } from '../quality';
import { sunDirection } from './Sky';

const SHADOW_RANGE = 58;
/** 補光顏色由地平線色往天頂色偏移的比例。 */
const SKY_FILL = 0.35;
const SUN_DISTANCE = 150;

/** 主光、環境光與霧。陰影範圍跟著焦點移動，維持近處陰影清晰。 */
export class Lighting {
  private readonly sun: DirectionalLight;
  private readonly direction: Vector3;
  private readonly texelSize: number;

  constructor(scene: Scene, theme: ThemeDef, quality: QualityPreset) {
    this.direction = sunDirection(theme);
    this.sun = new DirectionalLight(new Color(theme.sunColor), theme.sunIntensity);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(quality.shadowMap);
    const camera = this.sun.shadow.camera;
    camera.left = camera.bottom = -SHADOW_RANGE;
    camera.right = camera.top = SHADOW_RANGE;
    camera.near = 10;
    camera.far = 320;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.06;
    this.sun.shadow.radius = 2.5;
    this.texelSize = (SHADOW_RANGE * 2) / quality.shadowMap;
    scene.add(this.sun, this.sun.target);
    // 陰影處以天空冷色補光，與暖色陽光形成對比
    const fill = new Color(theme.skyHorizon).lerp(new Color(theme.skyTop), SKY_FILL);
    scene.add(new HemisphereLight(fill, new Color(theme.ground), theme.ambient * 1.05));
    scene.fog = new Fog(new Color(theme.fogColor), theme.fogNear, theme.fogFar);
    scene.environmentIntensity = theme.ambient * 0.75;
  }

  /** 將陰影中心對齊到貼圖格，避免移動時邊緣閃爍。 */
  focus(x: number, y: number, z: number): void {
    const snap = (v: number): number => Math.round(v / this.texelSize) * this.texelSize;
    this.sun.target.position.set(snap(x), snap(y), snap(z));
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.direction, SUN_DISTANCE);
  }

  dispose(): void {
    this.sun.shadow.dispose();
  }
}
