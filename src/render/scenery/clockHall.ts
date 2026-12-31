import { BackSide, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import { sunDirection } from '../environment/Sky';
import { box, GeoBuilder } from '../geometry';
import { editShader } from '../shading';
import { createNoiseNormalTexture } from '../textures';
import type { SceneryContext } from './scatter';
import { windTime } from './wind';

/** 大廳的尺寸；FLOOR 為爐床高度。 */
export const FLOOR = -22;
export const CEILING = 236;
const HALL_MARGIN = 86;
const CLOCK_RADIUS = 72;
const CLOCK_HEIGHT = 146;

export interface Hall {
  readonly center: Vector3;
  readonly radius: number;
}

export const hallOf = ({ field }: Pick<SceneryContext, 'field'>): Hall => ({
  center: new Vector3((field.minX + field.maxX) / 2, 0, (field.minZ + field.maxZ) / 2),
  radius: Math.hypot(field.maxX - field.minX, field.maxZ - field.minZ) / 2 + HALL_MARGIN,
});

/** 環形牆面：鉚接銅板、直立肋柱與一圈圈亮著的觀察窗。 */
const wallMaterial = (radius: number): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({ color: '#4b4238', roughness: 0.55, metalness: 0.6, side: BackSide });
  editShader(material, `clock-hall-${radius.toFixed(0)}`, (shader) => {
    shader.vertexShader = `varying vec2 vWall;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n      vWall = vec2(uv.x * ${(radius * Math.PI * 2).toFixed(2)}, (modelMatrix * vec4(position, 1.0)).y);`);
    shader.fragmentShader = `varying vec2 vWall;
      float wallHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 plate = vWall / vec2(11.0, 15.0);
        vec2 plateId = floor(plate);
        vec2 inPlate = fract(plate);
        float blur = clamp(fwidth(vWall.x) * 0.2, 0.0, 1.0);
        float seam = max(smoothstep(0.035, 0.0, min(inPlate.x, 1.0 - inPlate.x)), smoothstep(0.025, 0.0, min(inPlate.y, 1.0 - inPlate.y)));
        diffuseColor.rgb *= 0.72 + 0.5 * wallHash(plateId);
        diffuseColor.rgb *= 1.0 - seam * 0.65 * (1.0 - blur);
        // 直立肋柱：以明暗畫出圓弧
        float rib = abs(fract(vWall.x / 44.0) - 0.5) * 44.0;
        float ribBody = smoothstep(3.0, 2.6, rib);
        diffuseColor.rgb *= mix(1.0, 1.35 - rib * 0.3, ribBody);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.38, 0.16) * 0.7, ribBody * 0.6);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 pane = vec2(fract(vWall.x / 22.0) - 0.5, fract(vWall.y / 60.0) - 0.5) * vec2(22.0, 60.0);
        float window = smoothstep(3.1, 2.8, length(pane)) * (1.0 - ribBody);
        float bars = min(smoothstep(0.12, 0.24, abs(pane.x)), smoothstep(0.12, 0.24, abs(pane.y)));
        float awake = step(0.35, wallHash(floor(vWall / vec2(22.0, 60.0)) + 3.0));
        totalEmissiveRadiance += vec3(1.0, 0.55, 0.18) * window * bars * awake * 0.95;
        // 爐火由下往上映紅牆面
        totalEmissiveRadiance += vec3(0.9, 0.24, 0.04) * exp(-(vWall.y - ${FLOOR.toFixed(1)}) / 26.0) * 0.45;`);
  });
  return material;
};

/** 爐床：緩慢流動的熔融金屬，表面結著暗色硬殼。 */
const addFurnaceFloor = (ctx: SceneryContext, { center, radius }: Hall): void => {
  const material = new ShaderMaterial({
    fog: true,
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uNoise: { value: null } }]),
    vertexShader: `varying vec2 vAt;
      #include <fog_pars_vertex>
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D uNoise; uniform float uTime; varying vec2 vAt;
      #include <fog_pars_fragment>
      void main() {
        vec2 bend = texture2D(uNoise, vAt * 0.004 + uTime * 0.003).xy - 0.5;
        float a = texture2D(uNoise, vAt * 0.009 + bend * 0.35 + uTime * vec2(0.006, 0.002)).a;
        float b = texture2D(uNoise, vAt * 0.027 - bend * 0.3 - uTime * vec2(0.002, 0.007)).a;
        float heat = smoothstep(0.42, 0.72, a * 0.62 + b * 0.45);
        float crack = smoothstep(0.045, 0.0, abs(a - 0.47)) * 0.8;
        vec3 metal = mix(vec3(0.045, 0.018, 0.01), vec3(0.6, 0.1, 0.015), max(heat, crack));
        metal = mix(metal, vec3(1.25, 0.5, 0.1), smoothstep(0.55, 1.0, heat));
        gl_FragColor = vec4(metal, 1.0);
        #include <fog_fragment>
      }`,
  });
  material.uniforms.uNoise.value = createNoiseNormalTexture(3, [5, 10, 20, 40], 12);
  material.uniforms.uTime = windTime;
  const floor = new Mesh(new CircleGeometry(radius, 64), material);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(center.x, FLOOR, center.z);
  ctx.group.add(floor);
};

/** 透光的巨大鐘面，也是整個大廳的主光來源。 */
const addClockFace = (ctx: SceneryContext, { center, radius }: Hall): ((time: number) => void) => {
  const toLight = sunDirection(ctx.theme).setY(0).normalize();
  const clock = new Group();
  clock.position.copy(center).addScaledVector(toLight, radius - 5).setY(CLOCK_HEIGHT);
  clock.rotation.y = Math.atan2(-toLight.x, -toLight.z);
  const glass = new Mesh(new CircleGeometry(CLOCK_RADIUS, 96), new ShaderMaterial({
    uniforms: { uLight: { value: new Color(ctx.theme.sunColor) } },
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uLight; varying vec2 vAt;
      void main() {
        float d = length(vAt);
        float a = atan(vAt.x, vAt.y) / 6.2831853;
        float leading = max(smoothstep(0.012, 0.004, abs(fract(a * 24.0 + 0.5) - 0.5) / 24.0 * 6.28 * d) * step(0.3, d), smoothstep(0.008, 0.003, min(abs(d - 0.3), abs(d - 0.66))));
        float stain = 0.85 + 0.15 * sin(floor(a * 24.0) * 7.0 + floor(d * 3.0) * 3.0);
        vec3 light = uLight * mix(1.5, 0.75, d) * stain;
        gl_FragColor = vec4(mix(light, vec3(0.05, 0.025, 0.01), leading * 0.9), 1.0);
      }`,
  }));
  const frame = new GeoBuilder();
  const dark = '#2b170a';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const hour = i % 5 === 0;
    const length = hour ? 11 : 3.2;
    const at = CLOCK_RADIUS * 0.93 - length / 2;
    frame.add(box(hour ? 2.3 : 0.8, length, 0.8, 0.1), dark, { at: [Math.sin(a) * at, Math.cos(a) * at, 1], rot: [0, 0, -a] });
  }
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    frame.add(box(9.9, 7, 6, 0.8), i % 2 ? '#a8692c' : '#8a5524', { at: [Math.sin(a) * (CLOCK_RADIUS + 2.6), Math.cos(a) * (CLOCK_RADIUS + 2.6), 0.6], rot: [0, 0, -a] });
  }
  clock.add(glass, new Mesh(frame.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.7 })));
  const hand = (length: number, width: number): Mesh => {
    const mesh = new Mesh(
      new GeoBuilder().add(box(width, length, 1, 0.2), dark, { at: [0, length * 0.4, 0] }).add(box(width * 2.4, width * 2.4, 1, 0.2), dark, { at: [0, length * 0.68, 0], rot: [0, 0, Math.PI / 4] }).build(),
      new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
    );
    mesh.position.z = 2.4;
    clock.add(mesh);
    return mesh;
  };
  const [minute, hour] = [hand(CLOCK_RADIUS * 0.92, 2.6), hand(CLOCK_RADIUS * 0.62, 3.8)];
  ctx.group.add(clock);
  return (time) => {
    // 分針逐格跳動並略為回彈
    const tick = Math.floor(time);
    const settle = Math.exp(-(time - tick) * 9) * Math.cos((time - tick) * 34);
    minute.rotation.z = -((tick - settle) * Math.PI) / 30 - 0.6;
    hour.rotation.z = -(time * Math.PI) / 360 - 2.1;
  };
};

/** 建立整座大廳。 */
export const addClockHall = (ctx: SceneryContext): ((time: number) => void) => {
  const hall = hallOf(ctx);
  const { center, radius } = hall;
  const wall = new Mesh(new CylinderGeometry(radius, radius, CEILING - FLOOR, 72, 1, true), wallMaterial(radius));
  wall.position.set(center.x, (CEILING + FLOOR) / 2, center.z);
  const ceiling = new Mesh(new PlaneGeometry(radius * 2.1, radius * 2.1), new MeshStandardMaterial({ color: '#2e1b0e', roughness: 0.8, metalness: 0.3 }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(center.x, CEILING - 1, center.z);
  // 屋頂的放射狀大樑
  const beams = new GeoBuilder();
  for (let i = 0; i < 12; i++) beams.add(box(5, 9, radius * 2, 0.4), '#5a3819', { at: [center.x, CEILING - 7, center.z], rot: [0, (i / 12) * Math.PI, 0] });
  ctx.group.add(wall, ceiling, new Mesh(beams.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5 })));
  addFurnaceFloor(ctx, hall);
  return addClockFace(ctx, hall);
};
