import { DoubleSide, MeshStandardMaterial, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { WATER_LEVEL } from '../environment/Water';
import { createAmbientParticles, type Emitter } from '../fx/ambient/ambientParticles';
import { seaGlints, surf } from '../fx/ambient/weather';
import { ball, box, cone, cylinder, GeoBuilder, lathe, torus } from '../geometry';
import { withGrain } from '../surface';
import { addBalloons, addBridgePillars, addTo, grassGeometry, rockGeometry } from './common';
import { bushGeometry, palmGeometry } from './foliage';
import type { SceneryBuilder } from './index';
import { scatter, type SceneryContext } from './scatter';
import { addTrackside } from './trackside';
import { particleShare } from './weather';
import { createWindMaterial } from './wind';

/** 浪花沿堤岸的間距，以及離護欄外緣的距離（公尺）。 */
const SURF_SPACING = 13;
const SURF_OFFSET = 0.9;
/** 路面高出水面超過此距離時，浪花打不上來。 */
const SURF_REACH = 5.2;

/** 堤岸外就是海水的位置；浪花由護欄外側拋起，朝海面散落。 */
export const surfSpots = ({ track, terrain }: Pick<SceneryContext, 'track' | 'terrain'>): Emitter[] => {
  const { main } = track;
  const spots: Emitter[] = [];
  const [p, road] = [new Vector3(), new Vector3()];
  for (let s = 0; terrain && s < main.length; s += SURF_SPACING) {
    main.pointAt(s, 0, road);
    if (road.y - WATER_LEVEL > SURF_REACH) continue;
    for (const side of [-1, 1]) {
      main.pointAt(s, side * (main.hw[main.indexAt(s)] + main.shoulder + SURF_OFFSET), p);
      if (terrain.heightAt(p.x, p.z) > WATER_LEVEL - 0.4 || track.isInsideOther(main, p.x, p.y, p.z, SURF_OFFSET)) continue;
      spots.push({ at: new Vector3(p.x, WATER_LEVEL, p.z), direction: new Vector3(p.x - road.x, 0, p.z - road.z).normalize() });
    }
  }
  return spots;
};

const umbrellaGeometry = (color: string): BufferGeometry => {
  const builder = new GeoBuilder().add(cylinder(0.05, 0.05, 2.6, 8), '#f5efe2', { at: [0, 1.3, 0] });
  builder.add(cone(1.6, 0.65, 10), color, { at: [0, 2.6, 0] }).add(cone(0.85, 0.4, 10), '#ffffff', { at: [0, 2.82, 0] });
  builder.add(box(0.75, 0.16, 1.9, 0.06), '#ffffff', { at: [1.2, 0.4, 0] }).add(box(0.75, 0.14, 0.8, 0.06), color, { at: [1.2, 0.7, -0.95], rot: [0.8, 0, 0] });
  return builder.build();
};

const boatGeometry = (): BufferGeometry =>
  new GeoBuilder()
    .add(lathe([[0.01, 0], [1.1, 0.25], [1.5, 1], [1.55, 1.25]], 16), '#ffffff', { scale: [1, 1, 2.8] })
    .add(torus(1.52, 0.09), '#ff6a4d', { at: [0, 1.2, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 2.8, 1] })
    .add(cylinder(0.08, 0.1, 9, 8), '#c9a77a', { at: [0, 5, 0.4] })
    .add(cone(2.5, 7.4, 3), '#fff7e8', { at: [0, 5.2, -1.2], scale: [0.06, 1, 1] })
    .add(cone(1.6, 5.4, 3), '#ff9a5c', { at: [0, 4.2, 1.7], scale: [0.06, 1, 1] })
    .build();

const lighthouse = (ctx: SceneryContext): void => {
  const p = new Vector3();
  ctx.track.main.pointAt(ctx.track.main.distanceAt(10.6), 48, p);
  const builder = new GeoBuilder().add(rockGeometry(4, '#9a8c7a'), '#a39480', { scale: [13, 9, 13], at: [0, 0, 0] });
  for (let i = 0; i < 5; i++) builder.add(cylinder(2.6 - i * 0.28, 2.9 - i * 0.28, 4.4, 20), i % 2 ? '#ff5a4d' : '#ffffff', { at: [0, 8 + i * 4.4, 0] });
  builder.add(cylinder(2.3, 2.3, 0.4, 20), '#2b3550', { at: [0, 28, 0] }).add(cylinder(1.1, 1.1, 2.2, 14), '#ffe9a0', { at: [0, 29.2, 0] });
  builder.add(cone(1.7, 1.6, 14), '#ff5a4d', { at: [0, 31, 0] });
  addTo(ctx, builder.build(), 'concrete').position.set(p.x, -2, p.z);
};

/** 海平線上的遠方島嶼，提供景深。 */
const addIslands = (ctx: SceneryContext): void => {
  const { field } = ctx;
  const [cx, cz] = [(field.minX + field.maxX) / 2, (field.minZ + field.maxZ) / 2];
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + ctx.rng.range(-0.2, 0.2);
    const distance = ctx.rng.range(620, 900);
    const mesh = addTo(ctx, rockGeometry(20 + i, '#a08a6a', '#5a9a52'), 'rock', 1);
    mesh.position.set(cx + Math.cos(angle) * distance, -6, cz + Math.sin(angle) * distance);
    mesh.scale.set(ctx.rng.range(50, 120), ctx.rng.range(32, 95), ctx.rng.range(50, 110));
    mesh.castShadow = false;
  }
};

/** 陽光沙灘：椰林、陽傘、帆船、燈塔、浪花與熱氣球。 */
export const buildCoral: SceneryBuilder = (ctx) => {
  const palm = createWindMaterial(0.0011, { roughness: 0.75, side: DoubleSide });
  for (const lean of [0.35, 0.9]) scatter(ctx, { geometry: palmGeometry(lean), material: palm, count: 170, edge: [2.5, 48], height: [1.6, 40], scale: [0.85, 1.45], sink: 0.2 });
  const leafy = createWindMaterial(0.01);
  for (const [seed, colors] of [[1, ['#3f9a45', '#58b552', '#358a3e']], [2, ['#4d9a3a', '#7cc04f', '#3c8238']]] as const) {
    scatter(ctx, { geometry: bushGeometry(colors, seed), material: leafy, count: 260, edge: [2.5, 60], height: [3.1, 40], scale: [0.6, 1.9], sink: 0.1 });
  }
  const flowers = new GeoBuilder();
  const petals = ['#ff5f9a', '#ffd23e', '#ffffff', '#ff8a4d'];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05;
    flowers.add(cylinder(0.02, 0.02, 0.5, 4), '#3f9a45', { at: [Math.cos(a) * 0.4, 0.25, Math.sin(a) * 0.4] });
    flowers.add(ball(0.13, 6), petals[i % 4], { at: [Math.cos(a) * 0.4, 0.55, Math.sin(a) * 0.4], scale: [1, 0.6, 1] });
  }
  scatter(ctx, { geometry: flowers.build(), material: createWindMaterial(0.15), count: 330, edge: [1.6, 22], height: [3, 40], scale: [0.9, 1.7], castShadow: false });
  const grass = createWindMaterial(0.35);
  scatter(ctx, { geometry: grassGeometry('#3f8f3a', '#a6dc62', 16, 0.85, 1), material: grass, count: 8000, edge: [1.2, 32], height: [3.1, 40], scale: [0.8, 1.6], castShadow: false, tilt: 0 });
  const stone = withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 'rock');
  for (const seed of [1, 2, 3]) scatter(ctx, { geometry: rockGeometry(seed, '#a89a88', '#c2b49c'), material: stone, count: 60, edge: [3, 75], scale: [0.5, 2.8], maxSlope: 2, tilt: 0.5 });
  const cloth = withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), 'cloth');
  for (const color of ['#ff5a5f', '#1fb5c9', '#ffc02e']) scatter(ctx, { geometry: umbrellaGeometry(color), material: cloth, count: 32, edge: [3.5, 40], height: [0.9, 3.2], maxSlope: 0.25, scale: [1, 1.25] });

  addIslands(ctx);
  addTrackside(ctx);
  lighthouse(ctx);
  addBridgePillars(ctx, '#d9c6a5', -10, 9);
  const boats = Array.from({ length: 7 }, (_, i) => {
    const p = new Vector3();
    ctx.track.main.pointAt((i / 7) * ctx.track.length, (i % 2 ? 1 : -1) * ctx.rng.range(130, 200), p);
    const mesh = addTo(ctx, boatGeometry(), 'shell', 0.5);
    mesh.position.set(p.x, 0.1, p.z);
    mesh.rotation.y = ctx.rng.range(0, 6);
    mesh.visible = (ctx.terrain?.heightAt(p.x, p.z) ?? 0) < -2;
    return mesh;
  });
  ctx.group.add(
    createAmbientParticles({ style: surf, theme: ctx.theme, count: 140 * particleShare(ctx), emitters: surfSpots(ctx) }),
    createAmbientParticles({ style: seaGlints(170, WATER_LEVEL), theme: ctx.theme, count: 700 * particleShare(ctx) }),
  );
  const updateBalloons = addBalloons(ctx, 5, 38);
  return (time) => {
    updateBalloons(time);
    boats.forEach((boat, i) => {
      boat.position.y = Math.sin(time * 0.8 + i) * 0.18;
      boat.rotation.z = Math.sin(time * 0.6 + i * 2) * 0.05;
    });
  };
};
