import { DoubleSide, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { FLOWER_COLORS, flowerAt } from '../environment/flowerFields';
import { createAmbientParticles } from '../fx/ambient/ambientParticles';
import { petals, pollen } from '../fx/ambient/styles';
import { withGrain } from '../surface';
import { addTo, grassGeometry } from './common';
import { bushGeometry } from './foliage';
import type { SceneryBuilder } from './index';
import { blossomTree, cottage, hayBale, tulipClump, windmillSails, windmillTower } from './meadowModels';
import { scatter, type SceneryContext } from './scatter';
import { addTrackside } from './trackside';
import { createWindMaterial } from './wind';

/** 風車：控制點位置、離賽道的橫向距離（負為左側）、大小與屋頂顏色。 */
const WINDMILLS = [
  [0.9, 34, 1.15, '#d9677c'], [2.4, -36, 1.5, '#6f8fc0'], [4.6, 40, 1.25, '#e0915a'], [6.1, -34, 1.2, '#d9677c'], [7.9, 36, 1.45, '#6f8fc0'],
  [9.6, -44, 1.6, '#e0915a'], [11.2, 34, 1.3, '#d9677c'], [12.4, -40, 1.5, '#6f8fc0'], [13.9, 44, 1.35, '#e0915a'],
] as const;
/** 風車底座半徑加上走廊，須與任何一段路保持的距離。 */
const CLEARANCE = 9;
const COTTAGES = [1.7, 5.2, 8.7, 13.2] as const;

const placeBeside = ({ track: { main }, terrain, field }: SceneryContext, at: number, lateral: number): { p: Vector3; yaw: number } | null => {
  const s = main.distanceAt(at);
  const p = new Vector3();
  for (const side of [1, -1]) {
    main.pointAt(s, side * lateral, p);
    if (field.query(p.x, p.z, true, { edge: 0, height: 0 }).edge < CLEARANCE) continue;
    p.y = (terrain?.heightAt(p.x, p.z) ?? p.y) - 0.6;
    return { p, yaw: main.yawAt(s) + (Math.sign(side * lateral) * Math.PI) / 2 };
  }
  return null;
};

/** 巨大風車，風葉以略為不同的速度轉動。 */
const addWindmills = (ctx: SceneryContext): ((time: number) => void) => {
  const sails: { mesh: Mesh; speed: number; phase: number }[] = [];
  for (const [at, lateral, scale, roof] of WINDMILLS) {
    const spot = placeBeside(ctx, at, lateral);
    if (!spot) continue;
    const tower = addTo(ctx, windmillTower(roof), 'concrete', 0.8);
    tower.position.copy(spot.p);
    tower.rotation.y = spot.yaw;
    tower.scale.setScalar(scale);
    const mesh = new Mesh(windmillSails('#fdf6ea'), withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: DoubleSide }), 'cloth'));
    mesh.castShadow = true;
    mesh.position.set(0, 18.9, 4.7);
    tower.add(mesh);
    sails.push({ mesh, speed: ctx.rng.range(0.42, 0.62), phase: ctx.rng.range(0, 6) });
  }
  return (time) => sails.forEach(({ mesh, speed, phase }) => {
    mesh.rotation.z = phase + time * speed;
  });
};

/** 春天花田：條紋花田、風車、花樹與隨風飄落的花瓣。 */
export const buildMeadow: SceneryBuilder = (ctx) => {
  const { group, theme, quality } = ctx;
  const leafy = createWindMaterial(0.0016);
  for (const [seed, dark, light, count] of [[3, '#e07fa3', '#ffe3ec', 130], [4, '#e9a3b8', '#fff8f6', 110], [5, '#6fae54', '#cbe88a', 90]] as const) {
    scatter(ctx, { geometry: blossomTree(seed, dark, light), material: leafy, count, edge: [4, 95], scale: [0.95, 1.9], maxSlope: 0.6, sink: 0.2 });
  }
  const tulip = createWindMaterial(0.16, { side: DoubleSide });
  scatter(ctx, {
    geometry: tulipClump(1), material: tulip, count: 11000, edge: [5, 46], scale: [1.05, 1.6], castShadow: false, tilt: 0,
    tint: (x, z, edge) => {
      const spot = flowerAt(x, z, edge);
      return spot && FLOWER_COLORS[spot.color];
    },
  });
  const grass = createWindMaterial(0.35);
  scatter(ctx, { geometry: grassGeometry('#5f9a3c', '#c3e07a', 14, 0.6, 1), material: grass, count: 6000, edge: [0.8, 18], scale: [0.8, 1.5], castShadow: false, tilt: 0 });
  scatter(ctx, { geometry: bushGeometry(['#6fae54', '#8cc665', '#ffb3cb'], 6), material: createWindMaterial(0.01), count: 170, edge: [1.8, 40], scale: [0.4, 1], sink: 0.1 });
  scatter(ctx, { geometry: hayBale(), material: withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 'wood'), count: 40, edge: [4, 40], scale: [0.9, 1.4], maxSlope: 0.3 });
  COTTAGES.forEach((at, i) => {
    const spot = placeBeside(ctx, at, i % 2 ? 26 : -26);
    if (!spot) return;
    const house = addTo(ctx, cottage('#fbf1df', i % 2 ? '#c9705a' : '#8a9cc4'), 'concrete', 0.85);
    house.position.copy(spot.p);
    house.rotation.y = spot.yaw;
  });
  addTrackside(ctx);
  group.add(
    createAmbientParticles({ style: petals(38), theme, count: 2400 * quality.density }),
    createAmbientParticles({ style: pollen(30), theme, count: 900 * quality.density }),
  );
  return addWindmills(ctx);
};
