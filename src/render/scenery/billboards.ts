import { Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import type { SceneryContext } from './scatter';

const COUNT = 16;
const TURN_CURVATURE = 0.004;
const COLORS = ['#33e6ff', '#ff3fb4', '#ffc23e', '#8a5bff', '#4dffb0'];

const VERTEX = /* glsl */ `
attribute float aSeed; attribute float aTurn;
varying float vTurn; varying vec2 vUv; varying float vSeed; varying vec3 vTint; varying vec3 vFrame;
#include <fog_pars_vertex>
void main() {
  vUv = uv; vSeed = aSeed; vTurn = aTurn; vTint = instanceColor.rgb;
  vFrame = vTint * 1.1 / dot(vTint, vec3(0.2126, 0.7152, 0.0722));
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
varying float vTurn; varying vec2 vUv; varying float vSeed; varying vec3 vTint; varying vec3 vFrame;
#include <fog_pars_fragment>
float ring(vec2 p, float r) { return smoothstep(0.05, 0.0, abs(length(p) - r)); }
void main() {
  vec2 p = (vUv - 0.5) * vec2(3.2, 1.8);
  float kind = mod(floor(vSeed + 0.5), 4.0);
  float shape;
  if (kind < 1.0 && abs(vTurn) > 0.5) {
    // 指向彎道方向、依序亮起的箭頭
    float arrow = fract(uTime * 0.7 - p.x * vTurn * 1.1 - abs(p.y) * 0.9);
    shape = smoothstep(0.5, 0.55, arrow) * smoothstep(1.0, 0.95, arrow) * step(abs(p.y), 0.55);
  } else if (kind >= 1.0 && kind < 2.0) {
    // 旋轉的星形
    float a = atan(p.y, p.x) + uTime * 0.6;
    float star = 0.42 + 0.2 * cos(a * 5.0);
    shape = smoothstep(star + 0.03, star, length(p)) + ring(p, 0.76);
  } else if (kind >= 2.0 && kind < 3.0) {
    // 音樂等化器
    float bar = floor(p.x * 7.0);
    float level = 0.25 + 0.65 * abs(sin(uTime * 2.2 + bar * 1.7 + vSeed));
    shape = step(p.y + 0.7, level * 1.3) * step(0.18, fract(p.x * 7.0)) * step(-0.7, p.y) * step(0.2, fract(p.y * 9.0));
  } else {
    // 同心波紋
    shape = 0.0;
    for (int i = 0; i < 3; i++) shape += ring(p, fract(uTime * 0.35 + float(i) / 3.0) * 0.9);
  }
  vec2 border = min(vUv, 1.0 - vUv) * vec2(3.2, 1.8);
  float frame = smoothstep(0.07, 0.04, min(border.x, border.y));
  float scan = 0.82 + 0.18 * sin(vUv.y * 90.0 + uTime * 6.0);
  vec3 color = vTint * 0.2 + mix(vTint, vec3(1.0), 0.25) * shape * 1.6 * scan + vFrame * frame;
  gl_FragColor = vec4(color, 1.0);
  #include <fog_fragment>
}`;

/** 賽道外側的動態霓虹看板；圖案全由著色器產生。 */
export const addBillboards = (ctx: SceneryContext): ((time: number) => void) => {
  const { main } = ctx.track;
  const geometry = new PlaneGeometry(13, 7.3);
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(Float32Array.from({ length: COUNT }, (_, i) => i), 1));
  const turns = Array.from({ length: COUNT }, (_, i) => main.curvature[main.indexAt(((i + 0.5) / COUNT) * ctx.track.length)]);
  geometry.setAttribute('aTurn', new InstancedBufferAttribute(Float32Array.from(turns, (k) => (Math.abs(k) > TURN_CURVATURE ? Math.sign(k) : 0)), 1));
  const material = new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, side: DoubleSide, fog: true,
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 } }]),
  });
  const mesh = new InstancedMesh(geometry, material, COUNT);
  const p = new Vector3();
  const query = { edge: 0, height: 0 };
  for (let i = 0; i < COUNT; i++) {
    const s = ((i + 0.5) / COUNT) * ctx.track.length;
    const index = main.indexAt(s);
    const outside = Math.abs(main.curvature[index]) > TURN_CURVATURE ? -Math.sign(main.curvature[index]) : i % 2 ? 1 : -1;
    main.pointAt(s, outside * (main.hw[index] + main.shoulder + 9), p);
    const clear = ctx.field.query(p.x, p.z, true, query).edge > 7;
    // 看板朝向來車方向，方便行進中看清
    const yaw = main.yawAt(s) + Math.PI + outside * 0.55;
    mesh.setMatrixAt(i, new Matrix4().compose(new Vector3(p.x, p.y + 7.5, p.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3().setScalar(clear ? 1 : 0)));
    mesh.setColorAt(i, new Color(COLORS[i % COLORS.length]));
  }
  mesh.computeBoundingSphere();
  ctx.group.add(mesh);
  return (time) => {
    material.uniforms.uTime.value = time;
  };
};
