import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import type { ThemeDef } from '../../data/types';
import type { Look } from '../look';
import { THEME_TRAITS } from '../traits';

const VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uTop, uHorizon, uBottom, uSunColor, uSunDir;
uniform float uTime, uClouds, uStars, uAurora, uCity, uHaze;
varying vec3 vDir;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return s;
}

/** 受光判斷只需要大致形狀，用較少層數節省填充成本。 */
float softFbm(vec2 p) {
  return (0.5 * noise(p) + 0.25 * noise(p * 2.03 + 17.0) + 0.125 * noise(p * 4.12 + 51.5)) + 0.047;
}

void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;
  vec3 color = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55));
  color = mix(color, uBottom, smoothstep(0.0, -0.25, h));

  float sun = max(dot(dir, uSunDir), 0.0);
  color += uSunColor * (pow(sun, 900.0) * 6.0 + (pow(sun, 24.0) * 0.28 + pow(sun, 5.0) * 0.12) * uHaze);

  if (h > 0.01) {
    vec2 plane = dir.xz / (h + 0.12);
    if (uStars > 0.0) {
      vec2 cell = floor(dir.xz / (h + 0.5) * 150.0);
      float star = step(0.9965, hash(cell)) * (0.6 + 0.4 * sin(uTime * 2.0 + hash(cell + 3.0) * 40.0));
      color += star * uStars * smoothstep(0.05, 0.35, h);
    }
    if (uAurora > 0.0) {
      float ribbon = fbm(vec2(plane.x * 0.55 + uTime * 0.02, plane.y * 0.16 - uTime * 0.012));
      float curtain = pow(1.0 - abs(ribbon - 0.5) * 2.0, 9.0);
      float rays = 0.55 + 0.45 * noise(vec2(plane.x * 5.0 + uTime * 0.12, plane.y * 0.6));
      vec3 tint = mix(vec3(0.1, 1.0, 0.55), vec3(0.62, 0.25, 1.0), smoothstep(0.15, 0.75, h));
      color += tint * curtain * rays * uAurora * smoothstep(0.03, 0.22, h) * 1.35;
    }
    if (uClouds > 0.0) {
      // 蓬鬆積雲：以朝太陽偏移的第二次取樣估算受光面與陰影面
      vec2 p = dir.xz / (h + 0.3) * 1.55 + vec2(uTime * 0.008, 0.0);
      p += (noise(p * 1.7) - 0.5) * 0.35;
      float shape = fbm(p);
      float edge = 0.74 - uClouds * 0.42;
      float density = smoothstep(edge, edge + 0.13, shape);
      float lit = clamp((shape - softFbm(p + uSunDir.xz * 0.22)) * 3.2 + 0.62, 0.0, 1.0);
      vec3 shadow = mix(uHorizon, uTop, 0.45) * 0.92;
      vec3 cloud = mix(shadow, uSunColor * 1.12, lit);
      cloud += uSunColor * pow(sun, 12.0) * (1.0 - density) * 0.7;
      color = mix(color, cloud, density * 0.94 * smoothstep(0.02, 0.16, h));
    }
  }
  if (uCity > 0.0) {
    // 只用於反射：地平線附近的樓群燈光，讓車身與濕路面映出城市色彩
    float column = floor(atan(dir.x, dir.z) * 7.0);
    float tower = hash(vec2(column, 3.0));
    vec3 lamp = mix(vec3(0.15, 0.85, 1.0), mix(vec3(1.0, 0.2, 0.65), vec3(1.0, 0.72, 0.3), step(0.66, tower)), step(0.4, tower));
    color += lamp * uCity * smoothstep(-0.12, 0.02, h) * smoothstep(0.16 + tower * 0.4, 0.04, h) * (0.35 + tower * 0.75);
  }
  gl_FragColor = vec4(color, 1.0);
}`;

export const sunDirection = (theme: ThemeDef): Vector3 => {
  const azimuth = (theme.sunAzimuth * Math.PI) / 180;
  const elevation = (theme.sunElevation * Math.PI) / 180;
  return new Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation));
};

/** 程序化天空：漸層、太陽、雲、星空與極光。 */
export class Sky {
  readonly mesh: Mesh<SphereGeometry, ShaderMaterial>;

  constructor(theme: ThemeDef) {
    const material = new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, side: BackSide, depthWrite: false, fog: false,
      uniforms: {
        uTop: { value: new Color(theme.skyTop) }, uHorizon: { value: new Color(theme.skyHorizon) },
        uBottom: { value: new Color(theme.skyBottom) }, uSunColor: { value: new Color(theme.sunColor) },
        uSunDir: { value: sunDirection(theme) }, uTime: { value: 0 },
        uClouds: { value: theme.cloudiness }, uStars: { value: theme.stars }, uAurora: { value: theme.aurora }, uCity: { value: 0 },
        uHaze: { value: THEME_TRAITS[theme.id].airless ? 0.06 : 1 },
      },
    });
    this.mesh = new Mesh(new SphereGeometry(1, 32, 24), material);
    this.mesh.frustumCulled = false;
    // 最後才畫天空，被場景遮住的像素不必計算雲與極光
    this.mesh.renderOrder = 5;
  }

  update(time: number): void {
    this.mesh.material.uniforms.uTime.value = time;
  }

  /** 把天空、地面色與城市燈光烘焙成環境貼圖，讓金屬與烤漆有真實反射。 */
  bakeEnvironment(renderer: WebGLRenderer, look: Look): WebGLRenderTarget {
    const generator = new PMREMGenerator(renderer);
    const scene = new Scene();
    const material = this.mesh.material.clone();
    material.uniforms.uBottom.value = look.reflectedGround;
    material.uniforms.uCity.value = look.cityGlow;
    const dome = new Mesh(this.mesh.geometry, material);
    dome.frustumCulled = false;
    scene.add(dome);
    const target = generator.fromScene(scene, 0, 0.1, 100);
    generator.dispose();
    material.dispose();
    return target;
  }
}
