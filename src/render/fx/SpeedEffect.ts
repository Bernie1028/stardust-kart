import { Effect, EffectAttribute } from 'postprocessing';
import { Uniform } from 'three';

const FRAGMENT = /* glsl */ `
uniform float uStrength;
uniform float uFlash;

float speedNoise(float a) { return fract(sin(a * 91.17) * 43758.5453); }

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 toCenter = vec2(0.5, 0.46) - uv;
  float dist = length(toCenter * vec2(aspect, 1.0));
  vec4 color = inputColor;
  if (uStrength > 0.01) {
    float amount = smoothstep(0.24, 0.95, dist) * uStrength * 0.085;
    for (int i = 1; i <= 6; i++) color += texture2D(inputBuffer, uv + toCenter * amount * float(i) / 6.0);
    color /= 7.0;
    float angle = atan(toCenter.y, toCenter.x * aspect) * 26.0;
    float ray = speedNoise(floor(angle) + floor(time * 22.0) * 7.0);
    float line = smoothstep(0.86, 1.0, ray) * smoothstep(0.5, 0.08, abs(fract(angle) - 0.5)) * smoothstep(0.42, 1.0, dist);
    color.rgb += line * uStrength * 0.3;
  }
  // 限制最大亮度，避免強烈閃光造成不適
  color.rgb = mix(color.rgb, vec3(1.0), min(uFlash, 1.0) * 0.38);
  outputColor = color;
}`;

/** 加速時的放射模糊與速度線，以及雷擊閃光。 */
export class SpeedEffect extends Effect {
  constructor() {
    super('SpeedEffect', FRAGMENT, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map([['uStrength', new Uniform(0)], ['uFlash', new Uniform(0)]]),
    });
  }

  set strength(value: number) {
    this.uniforms.get('uStrength')!.value = value;
  }

  set flash(value: number) {
    this.uniforms.get('uFlash')!.value = value;
  }
}
