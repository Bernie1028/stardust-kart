import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { sunDirection } from '../environment/Sky';
import type { SceneryContext } from './scatter';
import { windTime } from './wind';

/** 行星在天空中的方向（度）與佔據的半張角。 */
const PLANET = { azimuth: 338, elevation: 15, halfAngle: 21 } as const;
const RING_TILT = new Vector3(0.34, 0.9, 0.27).normalize();

const directionOf = (azimuth: number, elevation: number): Vector3 => {
  const [a, e] = [(azimuth * Math.PI) / 180, (elevation * Math.PI) / 180];
  return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
};

const FRAGMENT = /* glsl */ `
uniform vec3 uCenter, uSun, uAxis, uSunColor; uniform float uTime; varying vec3 vDir;
float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm3(vec3 p) { return n3(p) * 0.5 + n3(p * 2.1) * 0.25 + n3(p * 4.3) * 0.125 + n3(p * 8.7) * 0.0625; }
/** 光環在半徑 r 的濃度；多道環縫的寬窄不一。 */
float ringDensity(float r) {
  if (r < 1.32 || r > 2.42) return 0.0;
  float fine = 0.55 + 0.45 * n3(vec3(r * 46.0, 1.0, 1.0));
  float broad = 0.35 + 0.65 * n3(vec3(r * 9.0, 4.0, 2.0));
  float gap = 1.0 - smoothstep(0.045, 0.02, abs(r - 1.98)) * 0.95;
  return fine * broad * gap * smoothstep(1.32, 1.46, r) * smoothstep(2.42, 2.3, r);
}
void main() {
  vec3 dir = normalize(vDir);
  float along = dot(dir, uCenter);
  float d2 = dot(uCenter, uCenter) - along * along;
  float hit = along - sqrt(max(0.0, 1.0 - d2));
  bool onPlanet = d2 < 1.0 && along > 0.0;
  vec4 color = vec4(0.0);
  if (onPlanet) {
    vec3 n = dir * hit - uCenter;
    float latitude = dot(n, uAxis);
    vec3 flow = n * 3.0 + vec3(uTime * 0.004, 0.0, 0.0);
    float turbulence = fbm3(vec3(flow.x * 1.2, latitude * 9.0, flow.z * 1.2));
    float band = n3(vec3(latitude * 13.0 + turbulence * 1.7, 3.0, 5.0)) * 0.7 + n3(vec3(latitude * 34.0 + turbulence * 2.6, 9.0, 1.0)) * 0.3;
    vec3 surface = mix(vec3(0.56, 0.3, 0.2), vec3(0.95, 0.8, 0.6), smoothstep(0.2, 0.75, band));
    surface = mix(surface, vec3(0.36, 0.46, 0.58), smoothstep(0.55, 1.0, abs(latitude)) * 0.65);
    float sun = dot(n, uSun);
    float day = smoothstep(-0.06, 0.32, sun);
    // 光環投在行星表面的影子
    float reach = -dot(n, uAxis) / dot(uSun, uAxis);
    if (reach > 0.0) day *= 1.0 - 0.72 * ringDensity(length(n + uSun * reach));
    float limb = pow(1.0 - max(dot(n, -dir), 0.0), 3.2);
    vec3 lit = surface * day * uSunColor * 0.95 + vec3(1.0, 0.62, 0.38) * limb * day * 0.5;
    float disc = smoothstep(1.0, 0.994, d2);
    color = vec4(lit + vec3(0.006, 0.008, 0.014), disc);
  } else if (along > 0.0) {
    // 大氣外緣的薄光
    vec3 nearest = normalize(dir * along - uCenter);
    color = vec4(vec3(1.0, 0.68, 0.45) * uSunColor, exp(-(sqrt(d2) - 1.0) * 42.0) * 0.4 * smoothstep(-0.1, 0.5, dot(nearest, uSun)));
  }
  float t = dot(uCenter, uAxis) / dot(dir, uAxis);
  if (t > 0.0 && !(onPlanet && t > hit)) {
    vec3 q = dir * t - uCenter;
    float r = length(q);
    float density = ringDensity(r);
    if (density > 0.0) {
      // 行星擋住陽光的部分沒入黑暗
      float behind = dot(q, uSun);
      float shade = behind < 0.0 ? smoothstep(0.94, 1.06, length(q - uSun * behind)) : 1.0;
      vec3 ice = mix(vec3(0.62, 0.5, 0.42), vec3(0.98, 0.93, 0.85), n3(vec3(r * 21.0, 7.0, 3.0))) * uSunColor * (0.05 + 0.85 * shade);
      float a = density * 0.92;
      color = vec4(mix(color.rgb * color.a, ice, a), a + color.a * (1.0 - a));
      color.rgb /= max(color.a, 0.001);
      if (color.a > 1.0) color.a = 1.0;
    }
  }
  if (color.a < 0.003) discard;
  gl_FragColor = color;
}`;

/** 佔滿半個天空的環狀行星。以解析式求交繪製，任何距離都清晰且不受霧影響。 */
export const addPlanet = (ctx: SceneryContext): void => {
  const distance = 1 / Math.sin((PLANET.halfAngle * Math.PI) / 180);
  const mesh = new Mesh(new SphereGeometry(1, 48, 32), new ShaderMaterial({
    side: BackSide, transparent: true, depthWrite: false, fog: false,
    uniforms: {
      uCenter: { value: directionOf(PLANET.azimuth, PLANET.elevation).multiplyScalar(distance) }, uSun: { value: sunDirection(ctx.theme) },
      uAxis: { value: RING_TILT }, uSunColor: { value: new Color(ctx.theme.sunColor) }, uTime: windTime,
    },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: FRAGMENT,
  }));
  mesh.frustumCulled = false;
  // 透明物件中最先畫，其他特效才會疊在前面
  mesh.renderOrder = 6;
  ctx.group.add(mesh);
};
