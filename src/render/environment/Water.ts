import { Color, Mesh, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils, Vector4, type Texture } from 'three';
import type { ThemeDef } from '../../data/types';
import { sunDirection } from './Sky';
import type { Terrain } from './Terrain';

const VERTEX = /* glsl */ `
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uNormals, uTerrain;
uniform vec4 uTerrainRect;
uniform vec3 uShallow, uDeep, uSky, uSkyTop, uSunColor, uSunDir;
uniform float uTime, uLevel;
varying vec3 vWorld;
#include <fog_pars_fragment>

void main() {
  vec2 uv = vWorld.xz;
  vec4 a = texture2D(uNormals, uv * 0.021 + vec2(uTime * 0.012, uTime * 0.007));
  vec4 b = texture2D(uNormals, uv * 0.055 - vec2(uTime * 0.018, -uTime * 0.011));
  vec4 c = texture2D(uNormals, uv * 0.006 + uTime * 0.002);
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 view = toEye / dist;
  float calm = 1.0 / (1.0 + dist * 0.012);
  vec2 slope = (a.xy + b.xy - 1.0) * 0.55 * calm + (c.xy - 0.5) * 0.15;
  vec3 normal = normalize(vec3(slope.x, 1.0, slope.y));

  vec2 terrainUv = (uv - uTerrainRect.xy) / uTerrainRect.zw;
  float inside = step(0.0, terrainUv.x) * step(terrainUv.x, 1.0) * step(0.0, terrainUv.y) * step(terrainUv.y, 1.0);
  float depth = mix(9.0, uLevel - texture2D(uTerrain, terrainUv).r, inside);

  vec3 body = mix(uShallow, uDeep, smoothstep(0.2, 7.5, depth));
  float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(view, normal), 0.0), 5.0);
  vec3 reflected = reflect(-view, normal);
  vec3 sky = mix(uSky, uSkyTop, clamp(reflected.y, 0.0, 1.0));
  vec3 color = mix(body, sky, min(fresnel, 0.85));

  vec3 halfway = normalize(view + uSunDir);
  color += uSunColor * pow(max(dot(normal, halfway), 0.0), 420.0) * 3.5;

  float swash = sin(uTime * 0.9 + depth * 3.2 + a.a * 5.0) * 0.5 + 0.5;
  float foam = smoothstep(1.35, 0.0, depth) * smoothstep(0.38, 0.72, b.a * 0.6 + swash * 0.5);
  foam = max(foam, smoothstep(0.3, 0.0, depth));
  color = mix(color, vec3(1.0), foam * 0.85);
  gl_FragColor = vec4(color, smoothstep(0.0, 0.35, depth) * 0.25 + 0.75);
  #include <fog_fragment>
}`;

export const WATER_LEVEL = 0.4;

/** 帶有深度變化、岸邊泡沫與陽光反射的水面。 */
export class Water {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor(theme: ThemeDef, terrain: Terrain, normals: Texture) {
    const material = new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, transparent: true,
      uniforms: UniformsUtils.merge([UniformsLib.fog, {
        uTerrainRect: { value: new Vector4(terrain.minX, terrain.minZ, terrain.sizeX, terrain.sizeZ) },
        uShallow: { value: new Color('#2fd6cf') }, uDeep: { value: new Color('#0a63a8') },
        uSky: { value: new Color(theme.skyHorizon) }, uSkyTop: { value: new Color(theme.skyTop) },
        uSunColor: { value: new Color(theme.sunColor) }, uSunDir: { value: sunDirection(theme) },
        uTime: { value: 0 }, uLevel: { value: WATER_LEVEL }, uNormals: { value: null }, uTerrain: { value: null },
      }]),
    });
    material.uniforms.uNormals.value = normals;
    material.uniforms.uTerrain.value = terrain.createHeightTexture();
    const geometry = new PlaneGeometry(3200, 3200);
    geometry.rotateX(-Math.PI / 2);
    this.mesh = new Mesh(geometry, material);
    this.mesh.position.set(terrain.minX + terrain.sizeX / 2, WATER_LEVEL, terrain.minZ + terrain.sizeZ / 2);
  }

  update(time: number): void {
    this.mesh.material.uniforms.uTime.value = time;
  }
}
