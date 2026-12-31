import { Color, Euler, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry } from 'three';
import { createAmbientParticles, type Emitter } from '../fx/ambient/ambientParticles';
import { thruster } from '../fx/ambient/plumes';
import { iceGlints } from '../fx/ambient/styles';
import { ball, cylinder, GeoBuilder } from '../geometry';
import { applyGrain, GRAIN, withGrain } from '../surface';
import { createNoiseNormalTexture } from '../textures';
import { rockGeometry } from './common';
import type { SceneryBuilder, SceneryUpdate } from './index';
import { alongDeck, openSpots } from './placement';
import { addPlanet } from './planet';
import { addRollFrame } from './rollFrame';
import type { SceneryContext } from './scatter';
import { deckTruss, GREY, habitat, habitatWheel, habitatWindows, solarWing, wheelWindows } from './stationModels';
import { addTrackside } from './trackside';
import { windTime } from './wind';

const MODULES = 13;
const ASTEROIDS = 240;
/** 翻滾路段外框的顏色：冰藍漸轉為金色。 */
const RING_HUES = ['#7fd0ff', '#a8dcff', '#e4f2ff', '#ffe2a6', '#ffc05c', '#ff9a3c'];

const hull = (): MeshStandardMaterial => withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15 }), 'hull');
const lamp = (gain: number): MeshBasicMaterial => new MeshBasicMaterial({ vertexColors: true, color: new Color(gain, gain, gain) });

const addSolid = (parent: Group, geometry: BufferGeometry, material: MeshStandardMaterial): void => {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
};

/** 沿賽道外側交錯排列的艙段與太陽能翼，以支臂連到橋下桁架；回傳姿態噴嘴的位置。 */
const addModules = (ctx: SceneryContext): Emitter[] => {
  const { track, rng, field } = ctx;
  const { main } = track;
  const material = hull();
  const windows = lamp(1.35);
  const jets: Emitter[] = [];
  const p = new Vector3();
  for (let n = 0; n < MODULES; n++) {
    const s = ((n + 0.35) / MODULES) * main.length;
    const i = main.indexAt(s);
    if (ctx.roll?.contains(main, s)) continue;
    const isWing = n % 3 === 2;
    const lateral = (n % 2 ? 1 : -1) * (main.hw[i] + main.shoulder + (isWing ? 27 : 15));
    main.pointAt(s, lateral, p);
    if (field.query(p.x, p.z, true, { edge: 0, height: 0 }).edge < (isWing ? 20 : 11)) continue;
    const group = new Group();
    group.position.set(p.x, main.py[i] + (isWing ? 9 : rng.range(-3, 4)), p.z);
    group.rotation.set(0, main.yawAt(s) + Math.PI / 2 + rng.range(-0.25, 0.25), isWing ? 0 : rng.range(-0.08, 0.08));
    if (isWing) {
      addSolid(group, solarWing(), material);
      group.rotation.z = 0.5;
    } else {
      addSolid(group, habitat(), material);
      group.add(new Mesh(habitatWindows(), windows));
      const nose = new Vector3(Math.sign(rng.next() - 0.5), 0.15, 0);
      group.updateMatrixWorld(true);
      for (const y of [3.4, -3.4]) {
        const at = new Vector3(5.8 * nose.x, y, 0);
        jets.push({ at: group.localToWorld(at), direction: new Vector3(nose.x * 0.35, Math.sign(y), 0).normalize().transformDirection(group.matrixWorld), power: rng.range(0.8, 1.2) });
      }
    }
    ctx.group.add(group);
    // 支臂由橋面下方伸到艙段
    const from = new Vector3(main.px[i], main.py[i] - 3.4, main.pz[i]);
    const to = group.position.clone();
    const arm = new Mesh(new GeoBuilder().add(cylinder(0.55, 0.55, from.distanceTo(to), 10), GREY).build(), material);
    arm.position.copy(from).lerp(to, 0.5);
    arm.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize());
    ctx.group.add(arm);
  }
  return jets;
};

/** 內場上方緩緩自轉的居住環。 */
const addWheel = (ctx: SceneryContext): SceneryUpdate => {
  const [spot] = openSpots(ctx, 16, 60);
  if (!spot) return () => undefined;
  const tilt = new Group();
  tilt.position.set(spot.x, 108, spot.z);
  tilt.rotation.set(-1.05, 0.35, 0);
  const wheel = new Group();
  addSolid(wheel, habitatWheel(40), hull());
  wheel.add(new Mesh(wheelWindows(40), lamp(1.4)));
  tilt.add(wheel);
  ctx.group.add(tilt);
  return (time) => {
    wheel.rotation.z = time * 0.075;
  };
};

/** 漂浮的隕石，每顆以自己的軸緩慢翻滾。 */
const addAsteroids = (ctx: SceneryContext): void => {
  const { field, rng, quality } = ctx;
  const [cx, cz] = [(field.minX + field.maxX) / 2, (field.minZ + field.maxZ) / 2];
  const count = Math.round(ASTEROIDS * Math.max(0.5, quality.density));
  const query = { edge: 0, height: 0 };
  for (const [k, seed] of [41, 42, 43].entries()) {
    const matrices: Matrix4[] = [];
    const seeds: number[] = [];
    for (let i = 0; i < count / 3; i++) {
      const a = rng.range(0, Math.PI * 2);
      const distance = 90 + rng.next() ** 0.7 * 640;
      const [x, z] = [cx + Math.cos(a) * distance, cz + Math.sin(a) * distance * 0.9];
      const size = 1.2 + rng.next() ** 4 * (distance > 330 ? 34 : 9);
      const y = 52 + rng.range(-70, 90) * (0.35 + distance / 700);
      if (field.query(x, z, true, query).edge < size * 1.6 + 7) continue;
      matrices.push(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(a * 3, a * 5, a)), new Vector3(size, size * rng.range(0.7, 1.2), size * rng.range(0.8, 1.3))));
      seeds.push(rng.next(), rng.next(), rng.next(), rng.next());
    }
    const geometry = rockGeometry(seed, ['#8d8177', '#75706e', '#9a8a78'][k]);
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(new Float32Array(seeds), 4));
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    material.onBeforeCompile = (shader) => {
      applyGrain(shader, { ...GRAIN.boulder, size: 1.1 });
      shader.uniforms.uTime = windTime;
      shader.vertexShader = `attribute vec4 aSeed; uniform float uTime;
        vec3 tumble(vec3 v) { vec3 axis = normalize(aSeed.xyz - 0.5 + 0.01); float a = uTime * (0.05 + aSeed.w * 0.22); return v * cos(a) + cross(axis, v) * sin(a) + axis * dot(axis, v) * (1.0 - cos(a)); }\n${shader.vertexShader}`
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n        objectNormal = tumble(objectNormal);')
        .replace('#include <begin_vertex>', 'vec3 transformed = tumble(position);');
    };
    material.customProgramCacheKey = () => 'asteroid';
    const mesh = new InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.computeBoundingSphere();
    ctx.group.add(mesh);
  }
};

/** 依序閃爍的航道燈，標出遠處的橋面。 */
const addBeacons = (ctx: SceneryContext): SceneryUpdate => {
  const { track: { main } } = ctx;
  const p = new Vector3();
  const count = Math.floor(main.length / 24);
  const mesh = new InstancedMesh(ball(0.22, 8), new MeshBasicMaterial(), count * 2);
  for (let i = 0; i < count * 2; i++) {
    const s = Math.floor(i / 2) * 24 + 6;
    const index = main.indexAt(s);
    const hidden = ctx.track.isGapAt(s) || ctx.roll?.contains(main, s);
    main.pointAt(s, (i % 2 ? 1 : -1) * (main.hw[index] + main.shoulder + 0.7), p);
    mesh.setMatrixAt(i, new Matrix4().makeTranslation(p.x, hidden ? -1000 : p.y - 0.5, p.z));
  }
  mesh.computeBoundingSphere();
  ctx.group.add(mesh);
  const color = new Color();
  return (time) => {
    for (let i = 0; i < count * 2; i++) {
      const pulse = Math.exp(-(((time * 0.8 - Math.floor(i / 2) * 0.09) % 1 + 1) % 1) * 5);
      mesh.setColorAt(i, color.setRGB(0.25, 0.6, 1).multiplyScalar(0.35 + pulse * 3.4));
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
};

/** 環狀行星旁的太空站：白色艙段、旋轉居住環、太陽能翼與隕石帶。 */
export const buildOrbit: SceneryBuilder = (ctx) => {
  const { group, theme, quality } = ctx;
  addPlanet(ctx);
  addAsteroids(ctx);
  alongDeck(ctx, deckTruss(), hull(), 8, 1.4, (half) => new Vector3(half, 1, 1), 1);
  addRollFrame(ctx, null, RING_HUES);
  addTrackside(ctx);
  const jets = addModules(ctx);
  const updates = [addWheel(ctx), addBeacons(ctx)];
  group.add(
    createAmbientParticles({ style: thruster(9), theme, count: 26 * Math.max(0.5, quality.density), emitters: jets, uniforms: { uNoise: { value: createNoiseNormalTexture(3, [4, 8, 16, 32], 22) } } }),
    createAmbientParticles({ style: iceGlints(48), theme, count: 1300 * quality.density }),
  );
  return (time) => updates.forEach((update) => update(time));
};
