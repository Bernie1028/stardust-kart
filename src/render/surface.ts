import type { MeshStandardMaterial, WebGLProgramParametersWithUniforms } from 'three';
import { editShader } from './shading';
import { reliefTexture, type ReliefKind } from './relief';

export interface GrainStyle {
  readonly relief: ReliefKind;
  /** 紋理重複一次的長度（公尺）；越小越細。 */
  readonly size: number;
  /** 明暗變化的幅度。 */
  readonly tone: number;
  /** 表面凹凸的強度。 */
  readonly bump: number;
  /** 光澤變化的幅度。 */
  readonly gloss?: number;
  /** 會移動的物件以自身座標貼附，紋理才不會在表面滑動。 */
  readonly local?: boolean;
}

/** 各種表面的細節。遠處由貼圖縮小層級自動淡化成單色，不會閃爍。 */
export const GRAIN = {
  asphalt: { relief: 'grain', size: 1.1, tone: 0.6, bump: 0.1, gloss: 0.1 },
  hull: { relief: 'grain', size: 2.6, tone: 0.09, bump: 0.02, gloss: 0.12 },
  wetAsphalt: { relief: 'grain', size: 1.1, tone: 0.6, bump: 0.06, gloss: 0.1 },
  ground: { relief: 'grain', size: 1.3, tone: 0.6, bump: 0.6 },
  rock: { relief: 'rock', size: 3.2, tone: 0.7, bump: 1 },
  boulder: { relief: 'rock', size: 3.2, tone: 0.7, bump: 1, local: true },
  concrete: { relief: 'grain', size: 1.1, tone: 0.36, bump: 0.16, gloss: 0.3 },
  plant: { relief: 'fibre', size: 0.8, tone: 0.5, bump: 0.7, local: true },
  /** 沿路延伸的木板，以世界座標貼附。 */
  plank: { relief: 'fibre', size: 1.4, tone: 0.4, bump: 0.5 },
  wood: { relief: 'fibre', size: 0.9, tone: 0.6, bump: 0.7, local: true },
  fur: { relief: 'fur', size: 0.56, tone: 0.62, bump: 1.7, local: true },
  cloth: { relief: 'weave', size: 0.3, tone: 0.24, bump: 0.6, local: true },
  hide: { relief: 'pebble', size: 0.7, tone: 0.2, bump: 0.45, local: true },
  shell: { relief: 'grain', size: 0.3, tone: 0.06, bump: 0.05, local: true },
  rubber: { relief: 'pebble', size: 0.55, tone: 0.26, bump: 0.8, gloss: 0.3, local: true },
  paint: { relief: 'grain', size: 0.16, tone: 0.1, bump: 0.035, local: true },
} as const satisfies Record<string, GrainStyle>;

export type GrainKind = keyof typeof GRAIN;

const glsl = (value: number): string => value.toFixed(4);

/** 大型場景物件：只取最接近的投影面，並疊上大範圍變化避免看出重複。 */
const DOMINANT = `
      vec3 grainAxis = abs(vGrainNormal);
      bool grainUp = grainAxis.y >= max(grainAxis.x, grainAxis.z);
      bool grainSide = !grainUp && grainAxis.x > grainAxis.z;
      vec2 grainUv = grainUp ? grainAt3.xz : grainSide ? grainAt3.zy : grainAt3.xy;
      vec4 grain = texture2D(uGrain, grainUv);
      vec2 grainSlope = grain.xy - 0.5;
      grainTilt = grainUp ? vec3(grainSlope.x, 0.0, grainSlope.y) : grainSide ? vec3(0.0, grainSlope.y, grainSlope.x) : vec3(grainSlope, 0.0);
      grainHeight = grain.a + (texture2D(uGrain, grainUv * 0.17 + 0.37).a - 0.5) * 0.7;`;

/** 角色與車輛：三個投影面平滑混合，圓弧表面看不出接縫。 */
const BLENDED = `
      vec3 grainAxis = pow(abs(normalize(vGrainNormal)) + 0.0001, vec3(5.0));
      grainAxis /= grainAxis.x + grainAxis.y + grainAxis.z;
      vec4 grainX = texture2D(uGrain, grainAt3.zy);
      vec4 grainY = texture2D(uGrain, grainAt3.xz);
      vec4 grainZ = texture2D(uGrain, grainAt3.xy);
      grainTilt = vec3(0.0, grainX.yx - 0.5) * grainAxis.x + vec3(grainY.x - 0.5, 0.0, grainY.y - 0.5) * grainAxis.y + vec3(grainZ.xy - 0.5, 0.0) * grainAxis.z;
      grainHeight = dot(vec3(grainX.a, grainY.a, grainZ.a), grainAxis);`;

/** 自身座標到視角座標的旋轉；含每個實例的朝向並排除縮放，凹凸的受光方向與強度才正確。 */
const LOCAL_VERTEX = `
    vGrainPos = position;
    vGrainNormal = normal;
    mat3 grainTurn = mat3(modelViewMatrix);
    #ifdef USE_INSTANCING
      grainTurn = grainTurn * mat3(instanceMatrix);
    #endif
    vGrainTurn = mat3(normalize(grainTurn[0]), normalize(grainTurn[1]), normalize(grainTurn[2]));`;

const WORLD_VERTEX = `
    vec4 grainAt = vec4(transformed, 1.0);
    vec3 grainFacing = normal;
    #ifdef USE_INSTANCING
      grainAt = instanceMatrix * grainAt;
      grainFacing = mat3(instanceMatrix) * grainFacing;
    #endif
    vGrainPos = (modelMatrix * grainAt).xyz;
    vGrainNormal = mat3(modelMatrix) * grainFacing;`;

/** 依面的朝向選擇投影平面，不需要模型帶有貼圖座標。 */
export const applyGrain = (shader: WebGLProgramParametersWithUniforms, { relief, size, tone, bump, gloss = 0, local = false }: GrainStyle): void => {
  shader.uniforms.uGrain = reliefTexture(relief);
  const varyings = `varying vec3 vGrainPos; varying vec3 vGrainNormal; ${local ? 'varying mat3 vGrainTurn;' : ''}`;
  shader.vertexShader = `${varyings}\n${shader.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>${local ? LOCAL_VERTEX : WORLD_VERTEX}`);
  const sampling = local ? BLENDED : DOMINANT;
  shader.fragmentShader = `uniform sampler2D uGrain; ${varyings}\n${shader.fragmentShader}`
    .replace('#include <alphamap_fragment>', `
      vec3 grainAt3 = vGrainPos / ${glsl(size)};
      vec3 grainTilt;
      float grainHeight;
      ${sampling}
      diffuseColor.rgb *= max(1.0 + (grainHeight - 0.5) * ${glsl(tone)}, 0.0);
      #include <alphamap_fragment>`)
    .replace('#include <metalnessmap_fragment>', `roughnessFactor = clamp(roughnessFactor + (grainHeight - 0.5) * ${glsl(gloss)}, 0.06, 1.0);
      #include <metalnessmap_fragment>`)
    .replace('#include <clearcoat_normal_fragment_begin>', `
      normal = normalize(normal + ${local ? 'vGrainTurn' : 'mat3(viewMatrix)'} * grainTilt * ${glsl(bump * 2)});
      #include <clearcoat_normal_fragment_begin>`);
};

/** 替沒有其他著色器修改的材質加上表面細節，回傳同一個材質。 */
export const withGrain = <T extends MeshStandardMaterial>(material: T, kind: GrainKind): T => {
  editShader(material, `grain-${kind}`, (shader) => applyGrain(shader, GRAIN[kind]));
  return material;
};
