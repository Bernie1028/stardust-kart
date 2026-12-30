import { Effect } from 'postprocessing';
import { Uniform, Vector3 } from 'three';
import type { Grade } from '../look';

const FRAGMENT = /* glsl */ `
uniform vec3 uShadows, uHighlights;
uniform float uSaturation, uContrast;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 color = clamp(inputColor.rgb, 0.0, 1.0);
  float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color *= mix(uShadows, uHighlights, smoothstep(0.02, 0.6, light));
  color = max(mix(vec3(light), color, uSaturation), 0.0);
  // 在感知亮度上做柔和 S 曲線：暗部只略為下壓，保留細節
  vec3 tone = sqrt(min(color, vec3(1.0)));
  tone = mix(tone, tone * tone * (3.0 - 2.0 * tone), uContrast);
  outputColor = vec4(tone * tone, inputColor.a);
}`;

/** 色調映射之後的分區調色。 */
export class GradeEffect extends Effect {
  constructor(grade: Grade) {
    super('GradeEffect', FRAGMENT, {
      uniforms: new Map<string, Uniform>([
        ['uShadows', new Uniform(new Vector3(...grade.shadows))], ['uHighlights', new Uniform(new Vector3(...grade.highlights))],
        ['uSaturation', new Uniform(grade.saturation)], ['uContrast', new Uniform(grade.contrast)],
      ]),
    });
  }
}
