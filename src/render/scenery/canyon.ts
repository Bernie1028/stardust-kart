import { Color, MeshStandardMaterial, TorusGeometry, Vector3, type BufferAttribute, type BufferGeometry } from 'three';
import { valueNoise } from '../../core/noise';
import { createAmbientParticles } from '../fx/ambient/ambientParticles';
import { dustDevil, sunlitDust } from '../fx/ambient/weather';
import { bakeOcclusion, ball, box, capsule, cylinder, GeoBuilder, lathe } from '../geometry';
import { withGrain } from '../surface';
import { addBalloons, addBridgePillars, addDeckPortals, addTo, grassGeometry, rockGeometry } from './common';
import { bushGeometry } from './foliage';
import type { SceneryBuilder } from './index';
import { scatter, type SceneryContext } from './scatter';
import { addTrackside } from './trackside';
import { addGroundDrift, createWeatherNoise, particleShare } from './weather';
import { createWindMaterial } from './wind';

/** 風沙吹過路面的路段；刻意避開岔路入口。 */
const SAND = { color: '#dba06a', lit: '#ffe0b4', grain: 'vec3(0.9, 0.6, 0.34)', opacity: 0.5 } as const;
export const SAND_STRETCHES = [{ ...SAND, from: 8.5, to: 11.2 }, { ...SAND, from: 15.9, to: 17.7 }] as const;
const WIND = new Vector3(0.92, 0, 0.39).normalize();
/** 沙捲風在賽道外側遠處，與任何路面至少相隔的距離。 */
const DEVIL = { at: 12.5, distance: 72, clearance: 35, height: 26 } as const;

/** 沙捲風的位置：取離賽場中心較遠的一側；太靠近其他路段時不出現。 */
export const dustDevilSpot = ({ track: { main }, field }: Pick<SceneryContext, 'track' | 'field'>): Vector3 | null => {
  const s = main.distanceAt(DEVIL.at);
  const [cx, cz] = [(field.minX + field.maxX) / 2, (field.minZ + field.maxZ) / 2];
  const [a, b] = [1, -1].map((side) => {
    const p = new Vector3();
    main.pointAt(s, side * DEVIL.distance, p);
    return p;
  });
  const far = (p: Vector3): number => Math.hypot(p.x - cx, p.z - cz);
  const spot = far(a) > far(b) ? a : b;
  return field.query(spot.x, spot.z, true, { edge: 0, height: 0 }).edge > DEVIL.clearance ? spot : null;
};

/** 路面風沙、逆光的沙塵與遠處的沙捲風。 */
const addSandWind = (ctx: SceneryContext): void => {
  const { theme, terrain, group } = ctx;
  const noise = createWeatherNoise();
  addGroundDrift(ctx, noise, WIND, SAND_STRETCHES);
  group.add(createAmbientParticles({ style: sunlitDust(34), theme, count: 900 * particleShare(ctx) }));
  const spot = dustDevilSpot(ctx);
  if (!spot || ctx.calm) return;
  spot.y = terrain?.heightAt(spot.x, spot.z) ?? spot.y;
  group.add(createAmbientParticles({ style: dustDevil(DEVIL.height), theme, count: 110 * Math.max(0.5, particleShare(ctx)), emitters: [{ at: spot }], uniforms: { uNoise: { value: noise } } }));
};

const cactusGeometry = (arms: number): BufferGeometry => {
  const green = '#5f8f4a';
  const builder = new GeoBuilder().add(capsule(0.36, 2.6), green, { at: [0, 1.6, 0] });
  for (let i = 0; i < arms; i++) {
    const side = i % 2 ? 1 : -1;
    const y = 1.5 + i * 0.45;
    builder.add(capsule(0.22, 0.5), green, { at: [side * 0.55, y, 0], rot: [0, 0, Math.PI / 2] });
    builder.add(capsule(0.22, 0.9), '#6f9f55', { at: [side * 0.88, y + 0.5, 0] });
  }
  return builder.add(ball(0.16, 8), '#ff7a9a', { at: [0, 3.3, 0], scale: [1.4, 0.7, 1.4] }).build();
};

const STRATA = ['#b5684a', '#c27a55', '#cc8d68', '#b86f4f', '#d6a583', '#bf7651', '#ac6146'].map((c) => new Color(c));

/** 以雜訊擾動表面並依高度塗上岩層，讓基本形狀看起來像風化的砂岩。 */
const weather = (geometry: BufferGeometry, seed: number, amount: number, layer: number): BufferGeometry => {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const color = geometry.getAttribute('color') as BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const n = valueNoise(x * 0.55 + z * 0.4 + seed * 7, y * 0.6 + z * 0.35 + seed) - 0.5;
    const ledge = Math.sin(y * 2.1 + seed) * 0.35;
    const push = (n + ledge * 0.5) * amount;
    position.setXYZ(i, x + normal.getX(i) * push, y, z + normal.getZ(i) * push);
    const band = STRATA[Math.abs(Math.floor(y / layer + n * 0.9 + seed)) % STRATA.length];
    band.toArray(color.array, i * 3);
  }
  geometry.computeVertexNormals();
  return geometry;
};

/** 下寬上窄、頂部有帽岩的風化岩柱。 */
const spireGeometry = (seed: number): BufferGeometry => {
  const outline: [number, number][] = [[4.6, 0]];
  for (let i = 1; i <= 20; i++) {
    const t = i / 20;
    const waist = 3.5 - t * 1.6 + Math.sin(t * 9 + seed * 2) * 0.3;
    outline.push([i > 17 ? waist + 0.75 : waist, t * 19]);
  }
  outline.push([1.6, 19.7], [0.01, 19.9]);
  return bakeOcclusion(weather(new GeoBuilder().add(lathe(outline, 13), '#ffffff').build(), seed, 0.9, 1.5), 0, 9, 0.6);
};

/** 橫跨賽道的天然石拱；stretch 為高度倍率，上方有高架時要更高。 */
const addArch = (ctx: SceneryContext, at: number, stretch = 1.15): void => {
  const { main } = ctx.track;
  const s = main.distanceAt(at);
  const i = main.indexAt(s);
  const half = main.hw[i] + main.shoulder + 4.5;
  // 內緣保留餘裕，風化擾動後仍不會侵入路面
  const builder = new GeoBuilder().add(new TorusGeometry(half + 0.6, 3, 9, 34, Math.PI), '#ffffff', { scale: [1, stretch, 1.25] });
  for (const side of [-1, 1]) builder.add(lathe([[5.4, -6], [4.6, -2], [3.9, 1.5], [3, 3.5]], 13), '#ffffff', { at: [side * (half + 1), 0, 0] });
  const mesh = addTo(ctx, bakeOcclusion(weather(builder.build(), at, 0.8, 1.3), -2, 8, 0.62), 'rock', 0.95);
  const p = new Vector3();
  main.pointAt(s, 0, p);
  mesh.position.copy(p);
  mesh.rotation.y = main.yawAt(s);
};

const skullSign = (): BufferGeometry =>
  new GeoBuilder().add(cylinder(0.12, 0.14, 3, 8), '#7a4d30', { at: [0, 1.5, 0] }).add(box(2.2, 0.8, 0.14, 0.05), '#c98a52', { at: [0, 2.5, 0.1], rot: [0, 0, 0.06] }).build();

/** 夕陽峽谷：岩柱、石拱、仙人掌、風沙與熱氣球。 */
export const buildCanyon: SceneryBuilder = (ctx) => {
  const stone = withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }), 'rock');
  for (const seed of [1, 2, 3]) scatter(ctx, { geometry: spireGeometry(seed), material: stone, count: 26, edge: [11, 95], scale: [0.7, 2.4], sink: 1.5, maxSlope: 1.4, tilt: 0.04 });
  for (const seed of [5, 6, 7]) scatter(ctx, { geometry: rockGeometry(seed, '#b86a45', '#dda070'), material: stone, count: 95, edge: [2.5, 60], scale: [0.4, 2.6], maxSlope: 2, tilt: 0.5, sink: 0.25 });
  const sage = createWindMaterial(0.01);
  scatter(ctx, { geometry: bushGeometry(['#8f9a5a', '#a8ad6b', '#77854c'], 3), material: sage, count: 300, edge: [2, 60], scale: [0.4, 1.1], maxSlope: 0.6 });
  const plant = createWindMaterial(0.0006, {}, 0);
  for (const arms of [1, 2, 3]) scatter(ctx, { geometry: cactusGeometry(arms), material: plant, count: 75, edge: [2.5, 55], scale: [0.7, 1.5], maxSlope: 0.5 });
  const shrub = createWindMaterial(0.25);
  scatter(ctx, { geometry: grassGeometry('#8a6a35', '#e3c06a', 18, 0.8, 5), material: shrub, count: 2600, edge: [1.4, 34], scale: [0.7, 1.7], castShadow: false, maxSlope: 0.6 });
  scatter(ctx, { geometry: skullSign(), material: new MeshStandardMaterial({ vertexColors: true }), count: 14, edge: [2, 7], scale: [0.9, 1.2], maxSlope: 0.3 });
  addTrackside(ctx);
  addArch(ctx, 3.1, 1.6);
  addArch(ctx, 13.4);
  addBridgePillars(ctx, '#a4603c', -4, 8);
  addDeckPortals(ctx, '#a4603c', 9);
  addSandWind(ctx);
  return addBalloons(ctx, 7, 48);
};
