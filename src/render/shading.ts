import { ShaderChunk, type Color, type Material, type MeshStandardMaterial, type WebGLProgramParametersWithUniforms } from 'three';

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
export const editShader = (material: Material, key: string, edit: ShaderEdit): void => {
  material.onBeforeCompile = edit;
  material.customProgramCacheKey = () => key;
};

/** 一輛車所有材質共用的即時參數。 */
export interface KartUniforms {
  /** 輪廓光的顏色與強度。 */
  readonly rim: { readonly value: Color };
  /** 1 為完整顯示，越小越透明。 */
  readonly fade: { value: number };
}

/** 目前的多重取樣數，由 Stage 依畫質設定。 */
export const coverageSamples = { value: 1 };

/**
 * 淡出不使用透明混合，因此不需要排序、車身內部也不會互相透出。
 * 多重取樣時只覆蓋部分取樣點，結果平滑；沒有多重取樣時退回網點。
 */
const FADE_FRAGMENT = `#include <clipping_planes_fragment>
  if (uFade < 0.995) {
    float fadeNoise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float cover = floor(uFade * uSamples + fadeNoise) / uSamples;
    if (cover <= 0.0) discard;
    diffuseColor.a *= cover;
  }`;

/** 讓著色器支援 uFade 淡出。 */
export const addFade = (shader: WebGLProgramParametersWithUniforms, fade: KartUniforms['fade']): void => {
  shader.uniforms.uFade = fade;
  shader.uniforms.uSamples = coverageSamples;
  shader.fragmentShader = `uniform float uFade, uSamples;\n${shader.fragmentShader}`.replace('#include <clipping_planes_fragment>', FADE_FRAGMENT);
};

export interface KartSurface {
  /** 區分編譯快取，內容不同就必須不同。 */
  readonly key: string;
  /** 表面紋理。 */
  readonly detail: ShaderEdit;
  /** 依零件調整粗糙度的著色器片段。 */
  readonly roughness?: string;
}

/** 車輛材質：輪廓光讓角色從背景中跳出來，並可在擋住視線時淡出。 */
export const shadeKart = (material: MeshStandardMaterial, uniforms: KartUniforms, rimGain: number, surface: KartSurface): void => {
  editShader(material, `kart-${rimGain}-${surface.key}`, (shader) => {
    surface.detail(shader);
    addFade(shader, uniforms.fade);
    shader.uniforms.uRim = uniforms.rim;
    shader.fragmentShader = `uniform vec3 uRim;\n${shader.fragmentShader}`
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${surface.roughness ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rimFacing = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
        float rimUp = 0.35 + 0.65 * clamp(dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), 0.0, 1.0);
        totalEmissiveRadiance += (diffuseColor.rgb * 0.6 + 0.4) * uRim * rimFacing * rimFacing * rimFacing * rimUp * ${rimGain.toFixed(3)};`);
  });
};
