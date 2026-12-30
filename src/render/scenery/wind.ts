import { MeshStandardMaterial, type MeshStandardMaterialParameters } from 'three';
import { applyGrain, GRAIN } from '../surface';

/** 所有隨風擺動的材質共用同一個時間 uniform。 */
export const windTime = { value: 0 };

const LEAF_TRANSLUCENCY = 0.5;

/** 依頂點高度擺動的植被材質；逆光時葉片會透出陽光。 */
export const createWindMaterial = (strength: number, parameters: MeshStandardMaterialParameters = {}, translucency = LEAF_TRANSLUCENCY): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, ...parameters });
  material.onBeforeCompile = (shader) => {
    applyGrain(shader, GRAIN.plant);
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
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      #if NUM_DIR_LIGHTS > 0
        float backlit = max(dot(normalize(-vViewPosition), directionalLights[0].direction), 0.0);
        totalEmissiveRadiance += diffuseColor.rgb * directionalLights[0].color * (0.06 + backlit * backlit * backlit * 0.6) * ${translucency.toFixed(2)};
      #endif`);
  };
  material.customProgramCacheKey = () => `wind-${strength}-${translucency}`;
  return material;
};
