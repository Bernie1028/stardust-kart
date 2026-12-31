import { Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { createAmbientParticles, type Emitter } from '../fx/ambient/ambientParticles';
import { embers, gearSparks, steam } from '../fx/ambient/plumes';
import { dustMotes } from '../fx/ambient/styles';
import { createGearGates } from '../../sim/race/gearGate';
import { ball, box, cylinder, GeoBuilder, lathe, torus } from '../geometry';
import { withGrain } from '../surface';
import { createNoiseNormalTexture } from '../textures';
import { addClockHall, CEILING, FLOOR, hallOf } from './clockHall';
import { addFurnaceFire } from './furnace';
import { FLOOR_TRAIN, WALL_TRAINS, type GearTrainLayout } from './gearTrains';
import { gearGeometry, layoutTrain, meshedAngle } from './gears';
import type { SceneryBuilder, SceneryUpdate } from './index';
import { alongDeck, openSpots } from './placement';
import type { SceneryContext } from './scatter';
import { addTrackside } from './trackside';

const BRASS = '#c98a3a';
const COPPER = '#b0623a';
const IRON = '#5d5650';
const DARK_BRASS = '#8a5c26';
/** 直立大齒輪離路面的最小距離。 */
const GEAR_ROOM = 13;
const PENDULUM_LENGTH = 150;
/** 單擺週期由擺長決定。 */
const PENDULUM_PERIOD = 2 * Math.PI * Math.sqrt(PENDULUM_LENGTH / 9.8);
/** 直立齒輪的支柱在齒輪平面後方的距離。 */
const STAND_OFFSET = 5;
/** 各種大型物件與橫切路面的齒輪保持的距離。 */
const GATE_CLEARANCE = 72;
const GATE_CLEARANCE_NEAR = 9;
const STEAM_VENTS = 20;
const HANGER_SPACING = 40;

const brassMaterial = (roughness = 0.36): MeshStandardMaterial => withGrain(new MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0.72 }), 'concrete');

const addMesh = (parent: Group, geometry: BufferGeometry, material: MeshStandardMaterial, shadow = true): Mesh => {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};

const isNearGate = ({ track }: SceneryContext, x: number, z: number, distance: number): boolean =>
  createGearGates(track).some((gate) => Math.hypot(gate.x - x, gate.z - z) < distance);

interface GearTrain {
  readonly update: SceneryUpdate;
  /** 齒輪咬合處與火星噴出的方向。 */
  readonly contacts: readonly Emitter[];
}

/** 一組互相咬合的齒輪，平面由 parent 的朝向決定；每個齒輪都有往背面延伸的軸，連到 shaft 公尺外的支撐。 */
const createTrain = (parent: Group, { radii, bearings }: GearTrainLayout, thickness: number, speed: number, shaft: number, material: MeshStandardMaterial): GearTrain => {
  parent.updateMatrixWorld(true);
  const gears = layoutTrain(radii, bearings);
  const shafts = new GeoBuilder();
  const meshes = gears.map(({ x, y, radius }, i) => {
    const mesh = addMesh(parent, gearGeometry(radius, thickness, [BRASS, COPPER, DARK_BRASS][i % 3], IRON), material);
    mesh.position.set(x, y, 0);
    const axle = Math.max(0.7, radius * 0.07);
    shafts.add(cylinder(axle, axle, shaft, 14), IRON, { at: [x, y, -shaft / 2], rot: [Math.PI / 2, 0, 0] });
    return mesh;
  });
  addMesh(parent, shafts.build(), material);
  const contacts = gears.slice(1).map(({ bearing }, i): Emitter => {
    const driver = gears[i];
    const touch = new Vector3(driver.x + Math.cos(bearing) * driver.radius, driver.y + Math.sin(bearing) * driver.radius, 0);
    // 火星沿接觸點的切線、順著轉動方向甩出
    const spin = Math.sign(speed) * (i % 2 ? -1 : 1);
    return { at: parent.localToWorld(touch), direction: new Vector3(-Math.sin(bearing) * spin, Math.cos(bearing) * spin, 0).transformDirection(parent.matrixWorld) };
  });
  const update = (time: number): void => meshes.forEach((mesh, i) => {
    mesh.rotation.z = i === 0 ? time * speed : meshedAngle(gears[i - 1].radius, gears[i].radius, gears[i].bearing, meshes[i - 1].rotation.z);
  });
  return { update, contacts };
};

/** 賽道下方平放的巨大齒輪組，從路邊往下看就在腳下轉動。 */
const addFloorGears = (ctx: SceneryContext, material: MeshStandardMaterial): GearTrain[] => {
  const { track: { main }, rng } = ctx;
  const p = new Vector3();
  return [0.08, 0.3, 0.52, 0.76].map((at, i) => {
    main.pointAt(at * main.length, (i % 2 ? 1 : -1) * 20, p);
    const group = new Group();
    group.position.set(p.x, 14 + (i % 3) * 5, p.z);
    group.rotation.x = -Math.PI / 2;
    ctx.group.add(group);
    group.rotation.z = rng.range(0, 6);
    // 軸往下伸入爐床
    return createTrain(group, FLOOR_TRAIN, 4, 0.09, group.position.y - FLOOR, material);
  });
};

/** 立在賽道內外空地的直立齒輪，與路面同高，近得能看清齒面。 */
const addStandingGears = (ctx: SceneryContext, material: MeshStandardMaterial): GearTrain[] => {
  const { track: { main } } = ctx;
  const cursor = { index: 0, u: 0, s: 0, lateral: 0, distSq: 0 };
  return openSpots(ctx, GEAR_ROOM + 12, 62, 40).filter((spot) => !isNearGate(ctx, spot.x, spot.z, GATE_CLEARANCE)).slice(1, 9).map(({ x, z, room }, i) => {
    main.project(x, z, 0, Infinity, cursor);
    const group = new Group();
    group.position.set(x, main.py[cursor.index] + 5, z);
    // 齒輪平面與最近的路面平行，經過時看到完整的正面
    group.rotation.y = main.yawAt(cursor.s) + Math.PI / 2;
    ctx.group.add(group);
    const big = Math.min(23, room * 0.7);
    const layout: GearTrainLayout = { radii: [big, big * 0.52], bearings: [i % 2 ? 1.15 : 2] };
    const train = createTrain(group, layout, 3, i % 2 ? 0.16 : -0.13, STAND_OFFSET, material);
    const stand = new GeoBuilder();
    for (const gear of layoutTrain(layout.radii, layout.bearings)) {
      const height = group.position.y + gear.y - FLOOR;
      stand.add(box(3.4, height + 2, 3.4, 0.4), IRON, { at: [gear.x, gear.y + 1 - height / 2, -STAND_OFFSET] });
      stand.add(cylinder(2.1, 2.1, 4, 18), DARK_BRASS, { at: [gear.x, gear.y, -STAND_OFFSET], rot: [Math.PI / 2, 0, 0] });
    }
    addMesh(group, stand.build(), material);
    return train;
  });
};

/** 掛在牆面上的齒輪，提供遠景層次。 */
const addWallGears = (ctx: SceneryContext, material: MeshStandardMaterial): GearTrain[] => {
  const { center, radius } = hallOf(ctx);
  return Array.from({ length: 7 }, (_, i) => {
    const a = ((ctx.theme.sunAzimuth + 45 + i * 45) * Math.PI) / 180;
    const group = new Group();
    group.position.set(center.x + Math.sin(a) * (radius - 9), 84 + (i % 3) * 26, center.z + Math.cos(a) * (radius - 9));
    group.rotation.y = a + Math.PI;
    ctx.group.add(group);
    return createTrain(group, WALL_TRAINS[i % 2 ? 0 : 1], 5, i % 2 ? 0.07 : -0.08, 10, material);
  });
};

/** 從屋頂垂下的巨大鐘擺，在最寬敞的內場來回擺動。 */
const addPendulum = (ctx: SceneryContext, material: MeshStandardMaterial): SceneryUpdate => {
  const [spot] = openSpots(ctx, 20, 60).filter(({ x, z }) => !isNearGate(ctx, x, z, GATE_CLEARANCE));
  if (!spot) return () => undefined;
  const pivot = new Group();
  pivot.position.set(spot.x, 44 + PENDULUM_LENGTH, spot.z);
  const model = new GeoBuilder().add(cylinder(0.75, 0.75, PENDULUM_LENGTH, 12), DARK_BRASS, { at: [0, -PENDULUM_LENGTH / 2, 0] })
    .add(lathe([[0.01, -2.4], [6, -1.9], [8.6, -0.5], [8.8, 0], [8.6, 0.5], [6, 1.9], [0.01, 2.4]], 48), BRASS, { at: [0, -PENDULUM_LENGTH, 0], rot: [Math.PI / 2, 0, 0] })
    .add(torus(6.2, 0.35), COPPER, { at: [0, -PENDULUM_LENGTH, 1.9] }).add(torus(6.2, 0.35), COPPER, { at: [0, -PENDULUM_LENGTH, -1.9] });
  addMesh(pivot, model.build(), material);
  ctx.group.add(pivot);
  const swing = Math.min(0.24, (spot.room - 11) / PENDULUM_LENGTH);
  return (time) => {
    pivot.rotation.z = Math.sin((time * Math.PI * 2) / PENDULUM_PERIOD) * swing;
  };
};

/** 橋面由兩側吊桿掛在屋頂；桿子在護欄外，不擋視線。 */
const addHangers = (ctx: SceneryContext, material: MeshStandardMaterial): void => {
  const { track, group } = ctx;
  const { main } = track;
  const height = CEILING - 40;
  const rods = new GeoBuilder();
  const p = new Vector3();
  for (let s = HANGER_SPACING / 2; s < main.length; s += HANGER_SPACING) {
    const i = main.indexAt(s);
    for (const side of [-1, 1]) {
      main.pointAt(s, side * (main.hw[i] + main.shoulder + 1.1), p);
      if (track.isInsideOther(main, p.x, p.y, p.z, 2) || isNearGate(ctx, p.x, p.z, GATE_CLEARANCE_NEAR + main.hw[i])) continue;
      rods.add(cylinder(0.13, 0.13, height, 7), IRON, { at: [p.x, p.y - 1 + height / 2, p.z] }).add(cylinder(0.34, 0.34, 1.6, 12), BRASS, { at: [p.x, p.y + 0.2, p.z] });
      for (const y of [6, 18]) rods.add(cylinder(0.24, 0.24, 0.9, 10), BRASS, { at: [p.x, p.y + y, p.z] });
    }
  }
  if (!rods.isEmpty) addMesh(group, rods.build(), material);
  const girder = new GeoBuilder().add(box(2, 0.7, 1.1, 0.08), DARK_BRASS, { at: [0, -0.6, 0] }).add(box(0.12, 1.5, 7, 0.05), IRON, { at: [0.72, -0.8, 0] }).add(box(0.12, 1.5, 7, 0.05), IRON, { at: [-0.72, -0.8, 0] });
  alongDeck(ctx, girder.build(), material, 7, 1.5, (half) => new Vector3(half, 1, 1), 1);
};

/** 路旁鍋爐與噴汽管；回傳噴口供蒸汽使用。 */
const addBoilers = (ctx: SceneryContext, material: MeshStandardMaterial): Emitter[] => {
  const { track, rng } = ctx;
  const { main } = track;
  const vents: Emitter[] = [];
  const builder = new GeoBuilder();
  const p = new Vector3();
  for (let n = 0; n < STEAM_VENTS; n++) {
    const s = ((n + 0.5) / STEAM_VENTS) * main.length;
    const i = main.indexAt(s);
    const side = n % 2 ? 1 : -1;
    main.pointAt(s, side * (main.hw[i] + main.shoulder + 6.2), p);
    if (track.isInsideOther(main, p.x, p.y, p.z, 5) || isNearGate(ctx, p.x, p.z, GATE_CLEARANCE / 2)) continue;
    const tall = rng.range(3.5, 8);
    const column = p.y - FLOOR;
    builder.add(cylinder(2.5, 2.5, column + tall, 20), n % 3 ? COPPER : DARK_BRASS, { at: [p.x, p.y + (tall - column) / 2, p.z] });
    builder.add(ball(2.5, 20), n % 3 ? COPPER : DARK_BRASS, { at: [p.x, p.y + tall, p.z], scale: [1, 0.6, 1] });
    for (const y of [tall - 0.6, tall * 0.4, -3]) builder.add(torus(2.55, 0.17), BRASS, { at: [p.x, p.y + y, p.z], rot: [Math.PI / 2, 0, 0] });
    builder.add(cylinder(0.42, 0.42, 2.4, 12), IRON, { at: [p.x, p.y + tall + 2, p.z] }).add(cylinder(0.66, 0.5, 0.5, 12), BRASS, { at: [p.x, p.y + tall + 3.2, p.z] });
    vents.push({ at: new Vector3(p.x, p.y + tall + 3.5, p.z), direction: new Vector3(rng.range(-0.12, 0.12), 1, rng.range(-0.12, 0.12)), power: rng.range(0.8, 1.25) });
  }
  if (!builder.isEmpty) addMesh(ctx.group, builder.build(), material);
  return vents;
};

const emberPits = (ctx: SceneryContext): Emitter[] => {
  const { track: { main }, rng } = ctx;
  return Array.from({ length: 16 }, (_, i) => {
    const at = new Vector3();
    main.pointAt(((i + rng.next()) / 16) * main.length, (i % 2 ? 1 : -1) * rng.range(13, 24), at);
    return { at: at.setY(at.y - 20), power: rng.range(1.4, 2.8) };
  });
};

/** 巨型鐘錶內部：齒輪、鐘擺、鍋爐與熔爐，全在室內，下方是燃燒的熔岩。 */
export const buildClockwork: SceneryBuilder = (ctx) => {
  const { group, theme, quality } = ctx;
  const brass = brassMaterial();
  const updateHall = addClockHall(ctx);
  const standing = addStandingGears(ctx, brass);
  const trains = [...addFloorGears(ctx, brass), ...standing, ...addWallGears(ctx, brass)];
  const updatePendulum = addPendulum(ctx, brass);
  addHangers(ctx, brass);
  addTrackside(ctx);
  const noise = { uNoise: { value: createNoiseNormalTexture(3, [4, 8, 16, 32, 64], 21) } };
  addFurnaceFire(ctx, brass, noise);
  group.add(
    createAmbientParticles({ style: steam(9, 4.2), theme, count: 20 * Math.max(0.5, quality.density), emitters: addBoilers(ctx, brass), uniforms: noise }),
    createAmbientParticles({ style: embers(34), theme, count: 70 * quality.density, emitters: emberPits(ctx) }),
    createAmbientParticles({ style: gearSparks, theme, count: 44 * quality.density, emitters: standing.flatMap((t) => t.contacts) }),
    createAmbientParticles({ style: dustMotes(26), theme, count: 1500 * quality.density }),
  );
  return (time) => {
    updateHall(time);
    updatePendulum(time);
    trains.forEach((train) => train.update(time));
  };
};
