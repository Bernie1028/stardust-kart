import { ShaderChunk, type MeshStandardMaterial, type WebGLProgramParametersWithUniforms } from 'three';

/** 超過此亮度的反光只會造成閃爍，且可能超出半精度浮點上限。 */
const MAX_RADIANCE = '24.0';

const REPLACED = new Map<string, string>();

const patchChunk = (name: 'opaque_fragment' | 'fog_fragment', from: string, to: string): void => {
  if (REPLACED.has(name)) return;
  const source = ShaderChunk[name];
  if (!source.includes(from)) throw new Error(`Three.js 著色器片段 ${name} 已變更，需要更新 shading.ts`);
  REPLACED.set(name, source);
  ShaderChunk[name] = source.replace(from, to);
};

/** 對所有內建材質生效的調整：限制反光亮度，並讓霧朝太陽方向染上陽光色。需在編譯任何材質前呼叫。 */
export const installShaderPatches = (): void => {
  patchChunk('opaque_fragment', 'vec4( outgoingLight, diffuseColor.a )', `vec4( min( outgoingLight, vec3( ${MAX_RADIANCE} ) ), diffuseColor.a )`);
  patchChunk('fog_fragment', 'mix( gl_FragColor.rgb, fogColor, fogFactor )', 'mix( gl_FragColor.rgb, sunlitFog, fogFactor )');
  ShaderChunk.fog_fragment = ShaderChunk.fog_fragment.replace('#ifdef USE_FOG', `#ifdef USE_FOG
  vec3 sunlitFog = fogColor;
  #ifdef STANDARD
  #if NUM_DIR_LIGHTS > 0
    float fogSun = pow( max( dot( normalize( - vViewPosition ), directionalLights[ 0 ].direction ), 0.0 ), 6.0 );
    vec3 fogSunColor = directionalLights[ 0 ].color;
    fogSunColor /= max( max( fogSunColor.r, fogSunColor.g ), max( fogSunColor.b, 0.001 ) );
    sunlitFog = mix( fogColor, fogSunColor, fogSun * 0.45 );
  #endif
  #endif`);
};

type ShaderEdit = (shader: WebGLProgramParametersWithUniforms) => void;

/** 附加著色器修改；key 用來區分編譯快取，內容不同就必須不同。 */
export const editShader = (material: MeshStandardMaterial, key: string, edit: ShaderEdit): void => {
  material.onBeforeCompile = edit;
  material.customProgramCacheKey = () => key;
};

/** 輪廓光：使用天空色照亮模型邊緣，讓角色從背景中跳出來。 */
export const addRimLight = (material: MeshStandardMaterial, strength: number): void => {
  editShader(material, `rim-${strength}`, (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      #if NUM_HEMI_LIGHTS > 0
        float rimFacing = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
        float rimUp = 0.35 + 0.65 * clamp(dot(normal, hemisphereLights[0].direction), 0.0, 1.0);
        totalEmissiveRadiance += (diffuseColor.rgb * 0.6 + 0.4) * hemisphereLights[0].skyColor * rimFacing * rimFacing * rimFacing * rimUp * ${strength.toFixed(3)};
      #endif`);
  });
};
