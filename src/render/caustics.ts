import type { MeshStandardMaterialParameters, WebGLProgramParametersWithUniforms } from 'three';
import { MeshStandardMaterial } from 'three';
import { windTime } from './scenery/wind';
import { editShader } from './shading';
import { applyGrain, GRAIN, type GrainKind } from './surface';

/** 兩層互相流動的細胞狀光網相乘，近似水面聚焦的陽光。需先套用以世界座標貼附的 applyGrain。 */
const CAUSTICS = /* glsl */ `
uniform float uWaterTime;
float causticNet(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p);
  float near = 1.0, second = 1.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 cell = vec2(float(x), float(y));
    vec2 h = fract(sin(vec2(dot(i + cell, vec2(127.1, 311.7)), dot(i + cell, vec2(269.5, 183.3)))) * 43758.5453);
    float d = length(cell + 0.5 + 0.42 * sin(t + 6.2831 * h) - f);
    if (d < near) { second = near; near = d; } else second = min(second, d);
  }
  return 1.0 - smoothstep(0.0, 0.32, second - near);
}`;

export const applyCaustics = (shader: WebGLProgramParametersWithUniforms): void => {
  shader.uniforms.uWaterTime = windTime;
  shader.fragmentShader = `${CAUSTICS}\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      // 光紋隨深度與距離變淡，只落在朝上的面
      float causticFade = smoothstep(105.0, 12.0, length(vViewPosition)) * smoothstep(-0.1, 0.75, normalize(vGrainNormal).y);
      if (causticFade > 0.01) {
        vec2 causticAt = vGrainPos.xz + vGrainPos.y * 0.45;
        float net = causticNet(causticAt * 0.21 + vec2(uWaterTime * 0.05, 0.0), uWaterTime * 0.9) * 0.65
          + causticNet(causticAt * 0.37 - vec2(0.0, uWaterTime * 0.07), uWaterTime * 1.25 + 4.0) * 0.55;
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.72, 1.0, 0.94) * pow(net, 2.2) * 1.05 * causticFade;
      }`);
};

/** 水下物件的材質：表面紋理加上流動光紋。 */
export const createSunkenMaterial = (kind: GrainKind, parameters: MeshStandardMaterialParameters = {}): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, ...parameters });
  editShader(material, `sunken-${kind}`, (shader) => {
    applyGrain(shader, { ...GRAIN[kind], local: false });
    applyCaustics(shader);
  });
  return material;
};
