import {
  AdditiveBlending, BufferAttribute, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, Vector3, type IUniform,
} from 'three';
import { Rng } from '../../../core/Rng';
import type { ThemeDef } from '../../../data/types';
import { sunDirection } from '../../environment/Sky';
import { windTime } from '../../scenery/wind';
import { ambientUniforms, WAKE_COUNT } from './motion';

/** 粒子的發射點；省略時由樣式自行決定位置（例如圍繞鏡頭循環）。 */
export interface Emitter {
  readonly at: Vector3;
  readonly direction?: Vector3;
  /** 這個發射點的規模倍率。 */
  readonly power?: number;
}

export interface AmbientStyle {
  /**
   * 頂點著色器片段。可讀取 origin、direction、power、seed（四個 0–1 亂數）、uTime；
   * 需寫入 p（世界位置）、velocity、size（公尺）、vAlpha，可選寫入 vAge、spin。
   */
  readonly motion: string;
  /** 片段著色器：可讀取 at（-1 到 1）、vSeed、vAge、vAlpha、uSun、uSunView、uSky；需寫入 color（rgba）。 */
  readonly surface: string;
  /** glow 為自體發光（火花）；其餘以一般混合。 */
  readonly glow?: boolean;
  /** 依相對鏡頭的速度拉長，模擬曝光時間內的動態模糊。 */
  readonly streak?: number;
  /** 立體薄片（花瓣）：在空間中翻轉並依朝向受光，而不是永遠面向鏡頭。 */
  readonly tumbling?: boolean;
}

/** 車輛氣流把位置 p 推開多少；使用的著色器需宣告 uWakeFrom、uWakeTo。 */
export const WAKE_GLSL = /* glsl */ `
vec3 wakePush(vec3 p) {
  vec3 push = vec3(0.0);
  for (int i = 0; i < ${WAKE_COUNT}; i++) {
    float power = uWakeTo[i].w;
    if (power < 0.05) continue;
    vec3 a = uWakeFrom[i].xyz;
    vec3 ab = uWakeTo[i].xyz - a;
    float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.01), 0.0, 1.0);
    vec3 away = p - (a + ab * t);
    float force = exp(-dot(away, away) / 5.0) * power * smoothstep(0.0, 0.5, t);
    vec3 along = ab / max(length(ab), 0.1);
    push += (normalize(away + vec3(0.0, 0.4, 0.0)) * 1.5 + cross(along, away) * 0.7 + along * 0.8) * force;
  }
  return push;
}`;

const COMMON = /* glsl */ `
float hash1(float n) { return fract(sin(n * 91.7) * 43758.5453); }
${WAKE_GLSL}
/** 讓固定數量的粒子永遠圍繞鏡頭，超出範圍就從另一側出現。 */
vec3 aroundCamera(vec3 at, float box) { return mod(at - cameraPosition, box) - box * 0.5 + cameraPosition; }
/** 粒子靠近範圍邊緣時淡出，看不出循環。 */
float boxFade(vec3 p, float box) { return smoothstep(box * 0.5, box * 0.34, length(p - cameraPosition)); }`;

const BILLBOARD = /* glsl */ `
  vec4 center = viewMatrix * vec4(p, 1.0);
  float blur = 0.0;
  vec2 axis = vec2(sin(spin), cos(spin));
  if (uStreak > 0.0) {
    vec2 slide = (mat3(viewMatrix) * (velocity - uCameraVelocity)).xy * uStreak;
    blur = min(length(slide), 1.6);
    if (blur > 0.002) axis = normalize(slide);
  }
  vec2 corner = axis * position.y * (size + blur) + vec2(axis.y, -axis.x) * position.x * size;
  // 拉長後同樣的光分散到更大面積
  vAlpha *= size / (size + blur * 0.6);
  vView = center.xyz;
  center.xy += corner;
  vLight = 1.0;
  gl_Position = projectionMatrix * center;`;

const TUMBLING = /* glsl */ `
  vec3 turnAxis = normalize(seed.xyz * 2.0 - 1.0 + 0.01);
  vec3 q = vec3(position.xy, (position.x * position.x + position.y * position.y) * 0.9) * size;
  vec3 n = normalize(vec3(-position.xy * 1.8, 1.0));
  float cs = cos(spin), sn = sin(spin);
  q = q * cs + cross(turnAxis, q) * sn + turnAxis * dot(turnAxis, q) * (1.0 - cs);
  n = n * cs + cross(turnAxis, n) * sn + turnAxis * dot(turnAxis, n) * (1.0 - cs);
  vec4 center = viewMatrix * vec4(p + q, 1.0);
  float facing = dot(n, uSunDirection);
  float seen = dot(n, cameraPosition - p);
  // 看到背光面時，陽光會透過薄片
  vLight = facing * seen > 0.0 ? 0.55 + 0.75 * abs(facing) : 0.45 + 0.5 * abs(facing);
  vView = center.xyz;
  gl_Position = projectionMatrix * center;`;

const vertexShader = ({ motion, tumbling }: AmbientStyle): string => /* glsl */ `
attribute vec3 aOrigin; attribute vec4 aDirection; attribute vec4 aSeed;
uniform float uTime, uStreak; uniform vec3 uCameraVelocity, uSunDirection;
uniform vec4 uWakeFrom[${WAKE_COUNT}], uWakeTo[${WAKE_COUNT}];
varying vec2 vAt; varying vec4 vSeed; varying float vAge, vAlpha, vLight; varying vec3 vView;
${COMMON}
void main() {
  vec3 origin = aOrigin, direction = aDirection.xyz, p = aOrigin, velocity = vec3(0.0);
  vec4 seed = aSeed;
  float power = aDirection.w, size = 0.1, spin = 0.0;
  vAt = uv * 2.0 - 1.0; vSeed = aSeed; vAge = 0.0; vAlpha = 1.0;
  ${motion}
  ${tumbling ? TUMBLING : BILLBOARD}
}`;

const fragmentShader = ({ surface }: AmbientStyle): string => /* glsl */ `
uniform vec3 uSun, uSunView, uSky; uniform sampler2D uNoise; uniform float uTime;
varying vec2 vAt; varying vec4 vSeed; varying float vAge, vAlpha, vLight; varying vec3 vView;
void main() {
  vec2 at = vAt;
  if (vAlpha < 0.004) discard;
  vec4 color = vec4(1.0);
  ${surface}
  if (color.a < 0.004) discard;
  gl_FragColor = color;
}`;

export interface AmbientOptions {
  readonly style: AmbientStyle;
  readonly theme: ThemeDef;
  /** 沒有發射點時為總數；有發射點時為每個發射點的數量。 */
  readonly count: number;
  readonly emitters?: readonly Emitter[];
  readonly uniforms?: Readonly<Record<string, IUniform>>;
}

/** 位置完全由時間與亂數推算的環境粒子：不需每幀更新緩衝區，單一 draw call。 */
export const createAmbientParticles = ({ style, theme, count, emitters, uniforms = {} }: AmbientOptions): Mesh => {
  const total = Math.max(1, Math.round(count)) * (emitters?.length ?? 1);
  const rng = new Rng(77);
  const plane = new PlaneGeometry(1, 1, style.tumbling ? 3 : 1, style.tumbling ? 3 : 1);
  const geometry = new InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.getAttribute('position') as BufferAttribute);
  geometry.setAttribute('uv', plane.getAttribute('uv') as BufferAttribute);
  const origin = new Float32Array(total * 3);
  const direction = new Float32Array(total * 4);
  const seed = Float32Array.from({ length: total * 4 }, () => rng.next());
  const up = new Vector3(0, 1, 0);
  for (let i = 0; i < total; i++) {
    const emitter = emitters?.[i % emitters.length];
    emitter?.at.toArray(origin, i * 3);
    (emitter?.direction ?? up).toArray(direction, i * 4);
    direction[i * 4 + 3] = emitter?.power ?? 1;
  }
  geometry.setAttribute('aOrigin', new InstancedBufferAttribute(origin, 3));
  geometry.setAttribute('aDirection', new InstancedBufferAttribute(direction, 4));
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4));
  geometry.instanceCount = emitters && emitters.length === 0 ? 0 : total;
  const sun = sunDirection(theme);
  const sunView = new Vector3();
  const material = new ShaderMaterial({
    vertexShader: vertexShader(style), fragmentShader: fragmentShader(style),
    transparent: true, depthWrite: false, blending: style.glow ? AdditiveBlending : NormalBlending, side: DoubleSide,
    uniforms: {
      ...ambientUniforms, uTime: windTime, uStreak: { value: style.streak ?? 0 }, uNoise: { value: null },
      uSun: { value: new Color(theme.sunColor) }, uSky: { value: new Color(theme.skyTop).lerp(new Color(theme.skyHorizon), 0.5) },
      uSunDirection: { value: sun }, uSunView: { value: sunView }, ...uniforms,
    },
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = style.glow ? 19 : 18;
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    sunView.copy(sun).transformDirection(camera.matrixWorldInverse);
  };
  return mesh;
};
