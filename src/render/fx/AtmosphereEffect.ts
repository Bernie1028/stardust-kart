import { Effect, EffectAttribute } from 'postprocessing';
import { Color, Uniform, Vector2, Vector3, type PerspectiveCamera } from 'three';
import type { Look } from '../look';

const FRAGMENT = /* glsl */ `
uniform vec2 uSun;
uniform vec3 uShaftColor;
uniform float uShafts;
uniform float uSoftFrom;

float airNoise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

/** 遠景柔焦：只混合同樣位於遠處的鄰近像素，車輛與近處賽道的邊緣不會暈開。 */
vec3 softenFar(vec3 base, vec2 uv, float range) {
  float amount = smoothstep(uSoftFrom, uSoftFrom * 2.6, range);
  if (amount < 0.02) return base;
  vec3 sum = base;
  float total = 1.0;
  for (int i = 0; i < SOFT_SAMPLES; i++) {
    float turn = (float(i) + 0.5) * 2.399963;
    float radius = sqrt((float(i) + 0.5) / float(SOFT_SAMPLES)) * amount * 0.0022;
    vec2 at = uv + vec2(cos(turn) / aspect, sin(turn)) * radius;
    float weight = step(uSoftFrom, -getViewZ(readDepth(at)));
    sum += min(texture2D(inputBuffer, at).rgb, vec3(4.0)) * weight;
    total += weight;
  }
  return sum / total;
}

/** 光束：沿著朝向太陽的方向檢查天空有多少沒被遮住。 */
float shaftLight(vec2 uv, float range) {
  vec2 toSun = uSun - uv;
  float reach = length(toSun * vec2(aspect, 1.0));
  vec2 stride = toSun * min(1.0, 0.65 / max(reach, 0.001)) / float(SHAFT_SAMPLES);
  float jitter = airNoise(gl_FragCoord.xy);
  float open = 0.0;
  for (int i = 0; i < SHAFT_SAMPLES; i++) {
    vec2 at = uv + stride * (float(i) + jitter);
    // 畫面上緣以外視為開闊天空
    open += at.y > 1.0 ? 1.0 : step(0.99999, readDepth(at));
  }
  open /= float(SHAFT_SAMPLES);
  // 近處空氣薄，光束不會蓋住車輛與眼前的賽道
  return open * open * exp(-reach * 1.5) * smoothstep(12.0, 150.0, range);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  bool isSky = depth > 0.99999;
  float range = isSky ? 400.0 : -getViewZ(depth);
  vec3 color = isSky ? inputColor.rgb : softenFar(inputColor.rgb, uv, range);
  if (uShafts > 0.005) color += uShaftColor * uShafts * shaftLight(uv, range) * (isSky ? 0.55 : 1.0);
  outputColor = vec4(color, inputColor.a);
}`;

/** 太陽在視野外多遠時光束完全消失（與鏡頭方向的夾角餘弦）。 */
const FACING_START = 0.15;
const FACING_FULL = 0.7;

/**
 * 柔和體積光與遠景柔焦，依深度處理，不會影響近處的車輛與賽道。
 * 半透明物件（泡泡盾、火花、幽靈車）不寫入深度，會依背後的距離處理。
 */
export class AtmosphereEffect extends Effect {
  private readonly forward = new Vector3();
  private readonly projected = new Vector3();
  private strength = 0;

  constructor(private readonly view: PerspectiveCamera, private readonly sunDirection: Vector3, look: Look, samples: number) {
    super('AtmosphereEffect', FRAGMENT, {
      attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION,
      defines: new Map([['SHAFT_SAMPLES', samples.toFixed(0)], ['SOFT_SAMPLES', Math.ceil(samples / 2).toFixed(0)]]),
      uniforms: new Map<string, Uniform>([
        ['uSun', new Uniform(new Vector2())], ['uShaftColor', new Uniform(new Color(look.shaftColor))],
        ['uShafts', new Uniform(0)], ['uSoftFrom', new Uniform(look.softFrom)],
      ]),
    });
    this.strength = look.shafts;
  }

  override update(): void {
    this.view.getWorldDirection(this.forward);
    const facing = Math.min(1, Math.max(0, (this.forward.dot(this.sunDirection) - FACING_START) / (FACING_FULL - FACING_START)));
    this.uniforms.get('uShafts')!.value = this.strength * facing;
    if (facing === 0) return;
    this.projected.copy(this.sunDirection).multiplyScalar(1000).add(this.view.position).project(this.view);
    (this.uniforms.get('uSun')!.value as Vector2).set(this.projected.x * 0.5 + 0.5, this.projected.y * 0.5 + 0.5);
  }
}
