import { BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, Vector3, type Texture } from 'three';
import { smoothstep } from '../../../core/math';
import type { Track } from '../../../sim/track/Track';
import { windTime } from '../../scenery/wind';
import { WAKE_GLSL } from './ambientParticles';
import { ambientUniforms, WAKE_COUNT } from './motion';

/** 每一層離路面的高度（公尺）；多層疊起來才有厚度。 */
const LAYERS = [0.07, 0.2, 0.36];
const STEP = 2;
const COLUMNS = 12;
/** 兩端淡入淡出的長度（公尺）。 */
const END_FADE = 24;

export interface GroundDriftOptions {
  readonly track: Track;
  /** 起訖位置（控制點編號）。 */
  readonly from: number;
  readonly to: number;
  readonly color: string;
  readonly lit: string;
  readonly opacity: number;
  readonly layers: number;
  /** 風向（世界座標，單位向量）。 */
  readonly wind: Vector3;
  readonly noise: Texture;
}

const VERTEX = /* glsl */ `
attribute float aFade, aLayer;
uniform vec4 uWakeFrom[${WAKE_COUNT}], uWakeTo[${WAKE_COUNT}];
varying vec3 vAt; varying vec2 vPush; varying float vFade, vLayer;
${WAKE_GLSL}
void main() {
  vAt = position; vLayer = aLayer;
  vec3 push = wakePush(position);
  vPush = push.xz;
  vFade = aFade * smoothstep(130.0, 60.0, length(position - cameraPosition));
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise; uniform float uTime, uOpacity; uniform vec2 uWind; uniform vec3 uColor, uLit;
varying vec3 vAt; varying vec2 vPush; varying float vFade, vLayer;
/** 把雜訊高度拉開到 0–1。 */
float relief(vec2 uv) { return clamp((texture2D(uNoise, uv).a - 0.3) / 0.26, 0.0, 1.0); }
void main() {
  // 車輛經過時，沙流被推開並在車後捲曲
  vec2 at = vAt.xz - vPush * 1.6;
  vec2 warp = texture2D(uNoise, at * 0.011 - uWind * uTime * 0.03).xy - 0.5;
  float along = dot(at, uWind) - uTime * (7.5 + vLayer * 1.5);
  float across = dot(at, vec2(uWind.y, -uWind.x)) + warp.x * 7.0;
  float broad = relief(vec2(along * 0.009, across * 0.05) + vLayer * 0.31);
  float thin = relief(vec2(along * 0.021, across * 0.16) + warp * 0.4 + vLayer * 0.17);
  float gust = smoothstep(-0.55, 0.6, sin(uTime * 0.55 - dot(vAt.xz, uWind) * 0.05));
  float body = broad * 0.5 + thin * 0.5;
  float stream = smoothstep(0.42, 0.8, body + vLayer * -0.04) * gust;
  float grain = 0.55 + 0.6 * relief((at - uWind * uTime * 7.5) * 0.4);
  float cleared = 1.0 - 0.7 * smoothstep(0.3, 1.6, length(vPush));
  float alpha = stream * grain * cleared * vFade * uOpacity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(mix(uColor, uLit, smoothstep(0.55, 0.9, thin)), alpha);
}`;

/** 貼著路面流動的風沙或吹雪：沿路面鋪設的薄層，不會切進地面，也不會擋住視線。 */
export const createGroundDrift = ({ track, from, to, color, lit, opacity, layers, wind, noise }: GroundDriftOptions): Mesh => {
  const { main } = track;
  const start = main.distanceAt(from);
  const span = main.distanceAt(to) - start;
  const rows = Math.max(2, Math.ceil(span / STEP) + 1);
  const heights = LAYERS.slice(0, layers);
  const position: number[] = [];
  const fade: number[] = [];
  const level: number[] = [];
  const index: number[] = [];
  const p = new Vector3();
  heights.forEach((height, layer) => {
    for (let row = 0; row < rows; row++) {
      const s = (row / (rows - 1)) * span;
      const half = main.hw[main.indexAt(start + s)] + main.shoulder - 0.3;
      const ends = smoothstep(0, END_FADE, s) * smoothstep(0, END_FADE, span - s);
      for (let column = 0; column <= COLUMNS; column++) {
        const t = (column / COLUMNS) * 2 - 1;
        main.pointAt(start + s, t * half, p);
        position.push(p.x, p.y + height, p.z);
        fade.push(ends * smoothstep(1, 0.86, Math.abs(t)));
        level.push(layer);
        if (row === rows - 1 || column === COLUMNS) continue;
        const a = (layer * rows + row) * (COLUMNS + 1) + column;
        index.push(a, a + 1, a + COLUMNS + 1, a + 1, a + COLUMNS + 2, a + COLUMNS + 1);
      }
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(position), 3));
  geometry.setAttribute('aFade', new BufferAttribute(Float32Array.from(fade), 1));
  geometry.setAttribute('aLayer', new BufferAttribute(Float32Array.from(level), 1));
  geometry.setIndex(index);
  const material = new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: 2,
    uniforms: {
      ...ambientUniforms, uTime: windTime, uNoise: { value: noise }, uOpacity: { value: opacity }, uWind: { value: { x: wind.x, y: wind.z } },
      uColor: { value: new Color(color) }, uLit: { value: new Color(lit) },
    },
  });
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 17;
  return mesh;
};
