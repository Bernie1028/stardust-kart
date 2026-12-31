import { Color, DoubleSide, MeshStandardMaterial, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { createSunkenMaterial } from '../caustics';
import { sunDirection } from '../environment/Sky';
import { createAmbientParticles, type Emitter } from '../fx/ambient/ambientParticles';
import { bubbles } from '../fx/ambient/plumes';
import { marineSnow } from '../fx/ambient/styles';
import { colossusHand, colossusHead, coralCluster, fallenColumn, kelp, templeColumn, templeGate } from './abyssModels';
import { addTunnel, tunnelOpenings } from './abyssTunnel';
import { addTo, rockGeometry } from './common';
import type { SceneryBuilder } from './index';
import { scatter, type SceneryContext } from './scatter';
import { addFishSchools, addJellyfish, addSunShafts, addWaterCeiling } from './seaLife';
import { addTrackside } from './trackside';
import { createWindMaterial } from './wind';

/** 立柱成對排列的路段：起點、終點（控制點編號）。 */
const COLONNADES = [[0.4, 1.7], [6.6, 7.1], [13.2, 14.4], [16, 17]] as const;
const COLUMN_SPACING = 17;
const GATES = [1.95, 7.3, 15.4] as const;
/** 巨像：控制點、橫向距離、大小、傾斜。 */
const HEADS = [[1.9, 31, 2, 0.24], [3.1, -30, 1.9, 0.34], [10.4, 30, 1.8, -0.28], [14.9, -33, 2.2, 0.2]] as const;
const HANDS = [[4.4, 24, 1.3], [8.7, -23, 1.15], [16.8, 24, 1.4]] as const;

const put = (ctx: SceneryContext, geometry: BufferGeometry, at: number, lateral: number, scale: number, tilt: number, sink: number): void => {
  const { track: { main }, terrain, field } = ctx;
  const s = main.distanceAt(at);
  const p = new Vector3();
  for (const side of [1, -1]) {
    main.pointAt(s, lateral * side, p);
    if (field.query(p.x, p.z, true, { edge: 0, height: 0 }).edge < 5 * scale) continue;
    const mesh = addTo(ctx, geometry, 'rock');
    mesh.material = createSunkenMaterial('rock');
    mesh.position.set(p.x, (terrain?.heightAt(p.x, p.z) ?? p.y) - sink, p.z);
    mesh.rotation.set(tilt * 0.6, main.yawAt(s) + (Math.sign(lateral * side) * Math.PI) / 2 + 0.5, tilt);
    mesh.scale.setScalar(scale);
    return;
  }
  geometry.dispose();
};

/** 路旁的柱廊，部分折斷、部分仍撐著柱頭。 */
const addColonnades = (ctx: SceneryContext): void => {
  const { track, terrain, rng } = ctx;
  const { main } = track;
  const p = new Vector3();
  const stone = createSunkenMaterial('rock');
  const models = [templeColumn(12, 1), templeColumn(12, 0.62), templeColumn(12, 0.3)];
  for (const [from, to] of COLONNADES) {
    for (let s = main.distanceAt(from); s < main.distanceAt(to); s += COLUMN_SPACING) {
      for (const side of [-1, 1]) {
        const i = main.indexAt(s);
        main.pointAt(s, side * (main.hw[i] + main.shoulder + 4.2), p);
        if (track.isInsideOther(main, p.x, p.y, p.z, 4)) continue;
        const mesh = addTo(ctx, models[rng.chance(0.5) ? 0 : 1 + rng.int(2)], 'rock');
        mesh.material = stone;
        mesh.position.set(p.x, (terrain?.heightAt(p.x, p.z) ?? p.y) - 0.5, p.z);
        mesh.rotation.set(rng.range(-0.05, 0.05), rng.range(0, 3), rng.range(-0.05, 0.05));
      }
    }
  }
};

const addGates = (ctx: SceneryContext): void => {
  const { main } = ctx.track;
  for (const at of GATES) {
    const s = main.distanceAt(at);
    const i = main.indexAt(s);
    const mesh = addTo(ctx, templeGate((main.hw[i] + main.shoulder) * 2 + 2.4), 'rock');
    mesh.material = createSunkenMaterial('rock');
    mesh.position.set(main.px[i], main.py[i] - 0.8, main.pz[i]);
    mesh.rotation.y = main.yawAt(s);
  }
};

const bubbleVents = (ctx: SceneryContext): Emitter[] => {
  const { track, rng, terrain } = ctx;
  const { main } = track;
  const p = new Vector3();
  const vents: Emitter[] = [];
  for (let n = 0; n < 34; n++) {
    const s = ((n + rng.next() * 0.7) / 34) * main.length;
    const i = main.indexAt(s);
    main.pointAt(s, (n % 2 ? 1 : -1) * (main.hw[i] + main.shoulder + rng.range(1.6, 7)), p);
    if (track.isInsideOther(main, p.x, p.y, p.z, 1.5)) continue;
    vents.push({ at: new Vector3(p.x, (terrain?.heightAt(p.x, p.z) ?? p.y) + 0.1, p.z), power: rng.range(0.8, 1.7) });
  }
  // 隧道破口下方的路旁也有氣泡，沿著光束升出頂部
  for (const opening of tunnelOpenings(track)) vents.push({ at: opening.setY((terrain?.heightAt(opening.x, opening.z) ?? opening.y) + 0.1), power: 1.5 });
  return vents;
};

/** 深海遺跡：倒塌的神殿與巨像、發光水母、魚群、光束與海雪。 */
export const buildAbyss: SceneryBuilder = (ctx) => {
  const { group, theme, quality } = ctx;
  addColonnades(ctx);
  addGates(ctx);
  addTunnel(ctx);
  for (const [at, lateral, scale, tilt] of HEADS) put(ctx, colossusHead(), at, lateral, scale, tilt, 1.2 * scale);
  for (const [at, lateral, scale] of HANDS) put(ctx, colossusHand(), at, lateral, scale, 0.12, 1.4);
  const stone = createSunkenMaterial('rock');
  scatter(ctx, { geometry: fallenColumn(), material: stone, count: 46, edge: [5, 34], scale: [0.8, 1.2], maxSlope: 0.6, tilt: 0.12, sink: 0.35 });
  for (const seed of [31, 32, 33]) scatter(ctx, { geometry: rockGeometry(seed, '#5f7672', '#4f7d62'), material: stone, count: 110, edge: [3, 70], scale: [0.5, 3.6], maxSlope: 2, tilt: 0.4 });
  const frond = createWindMaterial(0.0105, { side: DoubleSide, roughness: 0.6 });
  for (const [seed, base, tip] of [[1, '#1c5a3c', '#7fc06a'], [2, '#274f33', '#b7b455']] as const) {
    scatter(ctx, { geometry: kelp(seed, base, tip), material: frond, count: 420, edge: [3, 58], scale: [0.6, 1.5], maxSlope: 0.9, tilt: 0.1, sink: 0.2 });
  }
  // 珊瑚自體微光，在深水中仍看得出色彩
  const polyp = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: new Color('#26414a'), emissiveIntensity: 0.6 });
  for (const [seed, tones] of [[1, ['#ff6f8f', '#ffa07a']], [2, ['#a56bff', '#6fa8ff']], [3, ['#ffc857', '#ff8a5c']]] as const) {
    scatter(ctx, { geometry: coralCluster(seed, tones), material: polyp, count: 190, edge: [1.4, 26], scale: [0.6, 1.8], maxSlope: 0.9, tilt: 0.15 });
  }
  addTrackside(ctx);
  addWaterCeiling(ctx);
  addSunShafts(ctx, sunDirection(theme));
  addJellyfish(ctx);
  addFishSchools(ctx);
  group.add(
    createAmbientParticles({ style: marineSnow(34), theme, count: 3600 * quality.density }),
    createAmbientParticles({ style: bubbles(20), theme, count: 26 * quality.density, emitters: bubbleVents(ctx) }),
  );
  // 其餘動態都由共用的時間 uniform 驅動
  return () => undefined;
};
