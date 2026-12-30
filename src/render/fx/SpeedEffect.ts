import { Effect, EffectAttribute } from 'postprocessing';
import { Uniform } from 'three';

const VISIBLE = 0.01;

const FRAGMENT = /* glsl */ `
uniform float uStrength;
uniform float uFlash;

float speedNoise(float a) { return fract(sin(a * 91.17) * 43758.5453); }

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 toCenter = vec2(0.5, 0.46) - uv;
  float dist = length(toCenter * vec2(aspect, 1.0));
  vec4 color = inputColor;
  if (uStrength > 0.01) {
    #ifdef BLUR_SAMPLES
      // 每個像素的取樣起點錯開，殘影才會融成連續的模糊而不是一格一格
      float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      vec2 stride = toCenter * smoothstep(0.32, 1.0, dist) * uStrength * 0.06 / float(BLUR_SAMPLES);
      for (int i = 0; i < BLUR_SAMPLES; i++) color += texture2D(inputBuffer, uv + stride * (float(i) + jitter));
      color /= float(BLUR_SAMPLES) + 1.0;
    #endif
    float angle = atan(toCenter.y, toCenter.x * aspect) * 26.0;
    float ray = speedNoise(floor(angle) + floor(time * 22.0) * 7.0);
    float line = smoothstep(0.88, 1.0, ray) * smoothstep(0.5, 0.08, abs(fract(angle) - 0.5)) * smoothstep(0.55, 1.05, dist);
    color.rgb += line * uStrength * 0.2;
  }
  // 限制最大亮度，避免強烈閃光造成不適
  color.rgb = mix(color.rgb, vec3(1.0), min(uFlash, 1.0) * 0.38);
  outputColor = color;
}`;

/** 加速時的放射模糊與速度線，以及雷擊閃光。 */
export class SpeedEffect extends Effect {
  constructor() {
    super('SpeedEffect', FRAGMENT, { uniforms: new Map([['uStrength', new Uniform(0)], ['uFlash', new Uniform(0)]]) });
  }

  /** 取樣數為 0 時只保留速度線與閃光，可併入其他效果同一次繪製。需在建立繪製流程前設定。 */
  setBlurSamples(samples: number): void {
    if (samples > 0) this.defines.set('BLUR_SAMPLES', samples.toFixed(0));
    else this.defines.delete('BLUR_SAMPLES');
    this.setAttributes(samples > 0 ? EffectAttribute.CONVOLUTION : EffectAttribute.NONE);
  }

  /** 目前是否有任何可見效果；沒有時可跳過整次繪製。 */
  get active(): boolean {
    return this.uniforms.get('uStrength')!.value > VISIBLE || this.uniforms.get('uFlash')!.value > VISIBLE;
  }

  set strength(value: number) {
    this.uniforms.get('uStrength')!.value = value;
  }

  set flash(value: number) {
    this.uniforms.get('uFlash')!.value = value;
  }
}
