import { MeshStandardMaterial, type MeshStandardMaterialParameters } from 'three';

/** 所有隨風擺動的材質共用同一個時間 uniform。 */
export const windTime = { value: 0 };

/** 依頂點高度擺動的植被材質。 */
export const createWindMaterial = (strength: number, parameters: MeshStandardMaterialParameters = {}): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, ...parameters });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = windTime;
    shader.vertexShader = `uniform float uWind;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 windBase = instanceMatrix[3].xyz;
      #else
        vec3 windBase = vec3(0.0);
      #endif
      float windPower = position.y * position.y * ${strength.toFixed(4)};
      transformed.x += sin(uWind * 1.7 + windBase.x * 0.12 + windBase.z * 0.09 + position.x * 0.4) * windPower;
      transformed.z += cos(uWind * 1.3 + windBase.z * 0.14 + position.z * 0.4) * windPower * 0.7;`,
    );
  };
  material.customProgramCacheKey = () => `wind-${strength}`;
  return material;
};
