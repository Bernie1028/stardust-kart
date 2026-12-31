import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, MeshPhysicalMaterial, MeshStandardMaterial, Points, ShaderMaterial, Vector3 } from 'three';
import { ball, box, cone, cylinder, GeoBuilder } from '../geometry';
import { withGrain } from '../surface';
import { addTo, pineGeometry, rockGeometry } from './common';
import type { SceneryBuilder } from './index';
import { scatter, type SceneryContext } from './scatter';
import { addTrackside } from './trackside';
import { createWindMaterial } from './wind';

const SNOW_BOX = 70;
const SNOWFLAKES = 2600;
/** 小屋中心離護欄的距離，以及與任何一條路至少相隔的距離（小屋對角半徑約 3.8 公尺）。 */
const CABIN_DISTANCE = 9;
const CABIN_CLEARANCE = 5;
export const CABINS_AT = [0.7, 2.4, 6.2, 10.4, 16.1];

const crystalGeometry = (): BufferGeometry => {
  const builder = new GeoBuilder();
  const shards: [number, number, number, number][] = [[0, 0, 0.55, 3.4], [0.6, 0.3, 0.35, 2.2], [-0.5, 0.35, 0.3, 1.8], [0.1, -0.6, 0.28, 1.5]];
  shards.forEach(([x, z, r, h], i) => {
    const rot: [number, number, number] = [z * 0.5, i, -x * 0.5];
    builder.add(cylinder(r * 0.7, r, h * 0.75, 6), '#9fe4ff', { at: [x, h * 0.37, z], rot }).add(cone(r * 0.7, h * 0.3, 6), '#e2f8ff', { at: [x * 1.25, h * 0.88, z * 1.25], rot });
  });
  return builder.build();
};

const cabinGeometry = (): BufferGeometry => {
  const builder = new GeoBuilder().add(box(5, 3, 4, 0.1), '#7d5337', { at: [0, 1.4, 0] });
  for (const side of [-1, 1]) {
    builder.add(box(5.8, 0.28, 3, 0.08), '#5a3a28', { at: [0, 3.5, side * 1.2], rot: [side * 0.62, 0, 0] });
    builder.add(box(5.9, 0.3, 3.05, 0.12), '#f4f8ff', { at: [0, 3.72, side * 1.22], rot: [side * 0.62, 0, 0] });
  }
  return builder.add(box(0.8, 1.8, 0.8, 0.05), '#6b6f7c', { at: [1.5, 4.4, 0.6] }).add(box(1, 1.9, 0.1, 0.04), '#4b2f20', { at: [0, 0.95, 2.02] }).build();
};

const windowGeometry = (): BufferGeometry =>
  new GeoBuilder().add(box(0.9, 0.8, 0.12, 0.04), '#ffcf7a', { at: [-1.6, 1.7, 2.02] }).add(box(0.9, 0.8, 0.12, 0.04), '#ffcf7a', { at: [1.6, 1.7, 2.02] })
    .add(box(0.12, 0.8, 0.9, 0.04), '#ffcf7a', { at: [2.52, 1.7, 0] }).add(box(0.12, 0.8, 0.9, 0.04), '#ffcf7a', { at: [-2.52, 1.7, 0] }).build();

const snowmanGeometry = (): BufferGeometry =>
  new GeoBuilder().add(ball(0.9), '#f6faff', { at: [0, 0.75, 0] }).add(ball(0.65), '#f6faff', { at: [0, 1.95, 0] }).add(ball(0.46), '#f6faff', { at: [0, 2.85, 0] })
    .add(cone(0.09, 0.5, 8), '#ff8a3c', { at: [0, 2.85, 0.6], rot: [Math.PI / 2, 0, 0] })
    .add(ball(0.06, 6), '#15161f', { at: [0.16, 3, 0.41] }).add(ball(0.06, 6), '#15161f', { at: [-0.16, 3, 0.41] })
    .add(cylinder(0.5, 0.5, 0.18), '#e0484f', { at: [0, 2.45, 0] }).add(cylinder(0.32, 0.36, 0.5), '#2b3050', { at: [0, 3.45, 0] }).add(cylinder(0.58, 0.58, 0.07), '#2b3050', { at: [0, 3.22, 0] }).build();

/** 以相機為中心循環的飄雪，數量固定、不需每幀更新緩衝區。 */
const addSnowfall = (ctx: SceneryContext): ((time: number) => void) => {
  const count = Math.round(SNOWFLAKES * ctx.quality.density);
  const position = new Float32Array(count * 3);
  for (let i = 0; i < position.length; i++) position[i] = ctx.rng.next() * SNOW_BOX;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime; varying float vAlpha;
      void main() {
        vec3 p = position;
        p += vec3(sin(uTime * 0.6 + position.y) * 1.5 + uTime * 1.6, -uTime * (3.0 + fract(position.x) * 2.0), cos(uTime * 0.5 + position.x) * 1.5);
        p = mod(p - cameraPosition, ${SNOW_BOX.toFixed(1)}) - ${(SNOW_BOX / 2).toFixed(1)} + cameraPosition;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(130.0 / -mv.z, 9.0);
        vAlpha = smoothstep(${(SNOW_BOX / 2).toFixed(1)}, 14.0, -mv.z) * smoothstep(1.0, 3.5, -mv.z);
      }`,
    fragmentShader: 'varying float vAlpha; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.95), smoothstep(0.5, 0.1, d) * vAlpha * 0.65); }',
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  ctx.group.add(points);
  return (time) => {
    material.uniforms.uTime.value = time;
  };
};

/** 小屋預計蓋在這側；若那裡有另一段路就換邊，兩側都不行則不蓋。 */
export const cabinSpot = ({ track: { main }, field }: Pick<SceneryContext, 'track' | 'field'>, s: number, preferred: 1 | -1): { p: Vector3; side: 1 | -1 } | null => {
  for (const side of [preferred, -preferred as 1 | -1]) {
    const p = new Vector3();
    main.pointAt(s, side * (main.hw[main.indexAt(s)] + main.shoulder + CABIN_DISTANCE), p);
    if (field.query(p.x, p.z, true, { edge: 0, height: 0 }).edge > CABIN_CLEARANCE) return { p, side };
  }
  return null;
};

/** 極光雪山：雪松、冰晶、小屋與飄雪。 */
export const buildAurora: SceneryBuilder = (ctx) => {
  const tree = createWindMaterial(0.0009, {}, 0.2);
  scatter(ctx, { geometry: pineGeometry('#2f6b5c', '#eef5ff'), material: tree, count: 420, edge: [3, 85], scale: [0.8, 2], maxSlope: 0.9, sink: 0.2 });
  scatter(ctx, { geometry: pineGeometry('#3a7f78', '#ffffff'), material: tree, count: 300, edge: [6, 120], scale: [1, 2.5], maxSlope: 0.9, sink: 0.2 });
  const stone = withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), 'rock');
  for (const seed of [11, 12]) scatter(ctx, { geometry: rockGeometry(seed, '#6a7799', '#f2f7ff'), material: stone, count: 90, edge: [3, 70], scale: [0.5, 2.8], maxSlope: 2, tilt: 0.3 });
  const ice = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.08, metalness: 0, clearcoat: 1, emissive: new Color('#2aa8e8'), emissiveIntensity: 0.55, flatShading: true });
  scatter(ctx, { geometry: crystalGeometry(), material: ice, count: 120, edge: [2.2, 30], scale: [0.6, 1.7], tilt: 0.12, maxSlope: 1.2 });
  scatter(ctx, { geometry: snowmanGeometry(), material: new MeshStandardMaterial({ vertexColors: true }), count: 22, edge: [2.5, 9], scale: [0.8, 1.2], maxSlope: 0.35 });
  const wood = withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), 'wood');
  const lit = new MeshStandardMaterial({ vertexColors: true, emissive: new Color('#ffb04d'), emissiveIntensity: 2.6 });
  for (const at of CABINS_AT) {
    const { main } = ctx.track;
    const s = main.distanceAt(at);
    const spot = cabinSpot(ctx, s, ctx.rng.chance(0.5) ? 1 : -1);
    if (!spot) continue;
    const { p, side } = spot;
    const y = (ctx.terrain?.heightAt(p.x, p.z) ?? p.y) - 0.3;
    // 門面朝向賽道
    const yaw = main.yawAt(s) + (side * Math.PI) / 2;
    for (const [geometry, material] of [[cabinGeometry(), wood], [windowGeometry(), lit]] as const) {
      const mesh = addTo(ctx, geometry, 'wood');
      mesh.material = material;
      mesh.position.set(p.x, y, p.z);
      mesh.rotation.y = yaw;
    }
  }
  addTrackside(ctx);
  return addSnowfall(ctx);
};
