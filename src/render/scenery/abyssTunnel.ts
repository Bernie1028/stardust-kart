import { Color, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { Rng } from '../../core/Rng';
import type { Track } from '../../sim/track/Track';
import { createSunkenMaterial } from '../caustics';
import { box, GeoBuilder } from '../geometry';
import type { SceneryContext } from './scatter';

/** 半塌神殿長廊所在的路段（控制點編號）。 */
export const TUNNEL = { from: 4.2, to: 7.05 } as const;

/** 內壁到路肩外緣的距離。 */
const WALL_GAP = 1.6;
const WALL_HEIGHT = 5;
const VAULT_RISE = 8;
/** 牆腳埋入海床的深度。 */
const FOOTING = 4;
const RING = 3;
const COURSE = 2.6;
const THICKNESS = 1.1;
/** 每隔幾圈有一道凸出的拱肋。 */
const RIB_EVERY = 5;
const RIB_INSET = 0.45;
const PORTAL_THICKNESS = 2.6;

/** 破口：沿隧道的比例、離拱頂的弧長（右側為正）、前後與左右半徑。 */
const OPENINGS = [
  { along: 0.1, arc: -2, reach: 6, spread: 5 },
  { along: 0.32, arc: 9, reach: 9, spread: 9 },
  { along: 0.52, arc: -5, reach: 7, spread: 6.5 },
  { along: 0.7, arc: 8, reach: 7, spread: 7 },
  { along: 0.92, arc: -3, reach: 6, spread: 5.5 },
] as const;

const TONES = ['#a9b3a2', '#8c9a8c', '#98a596', '#7d9080', '#6d9178'];

interface ProfilePoint {
  /** 橫向位置（右側為正）與離路面的高度。 */
  readonly x: number;
  readonly y: number;
  /** 朝外的單位法線。 */
  readonly nx: number;
  readonly ny: number;
  /** 離拱頂的弧長，右側為正。 */
  readonly arc: number;
}

interface TunnelFrame {
  readonly from: number;
  readonly length: number;
  readonly half: number;
}

const frameOf = ({ main }: Track): TunnelFrame => {
  const from = main.distanceAt(TUNNEL.from);
  const length = main.distanceAt(TUNNEL.to) - from;
  let half = 0;
  for (let s = 0; s <= length; s += RING) half = Math.max(half, main.hw[main.indexAt(from + s)]);
  return { from, length, half: half + main.shoulder + WALL_GAP };
};

/** 直牆加橢圓拱頂的斷面，沿弧長等距取點。 */
const profile = (half: number): ProfilePoint[] => {
  const side: ProfilePoint[] = [];
  let arc = 0;
  let next = 0;
  const STEP = 0.005;
  for (let a = Math.PI / 2; a > 0; a -= STEP) {
    if (arc >= next) {
      const [nx, ny] = [Math.cos(a) / half, Math.sin(a) / VAULT_RISE];
      const n = Math.hypot(nx, ny);
      side.push({ x: Math.cos(a) * half, y: WALL_HEIGHT + Math.sin(a) * VAULT_RISE, nx: nx / n, ny: ny / n, arc });
      next += COURSE;
    }
    arc += Math.hypot(Math.sin(a) * half, Math.cos(a) * VAULT_RISE) * STEP;
  }
  // 直牆接續拱頂的節奏，兩者之間才不會留下縫隙
  for (let y = WALL_HEIGHT - (next - arc); y > -FOOTING; y -= COURSE) side.push({ x: half, y, nx: 1, ny: 0, arc: arc + WALL_HEIGHT - y });
  const left = side.slice(1).map((p) => ({ ...p, x: -p.x, nx: -p.nx, arc: -p.arc }));
  return [...left.reverse(), ...side];
};

/** 0 為破口中心、1 為邊緣；大於 1 代表牆體完整。 */
const holeDepth = (along: number, arc: number, length: number): number =>
  Math.min(...OPENINGS.map((o) => Math.hypot((along - o.along * length) / o.reach, (arc - o.arc) / o.spread)));

/** 隧道每塊石頭的位置與大小；基準形狀為邊長 1 的方塊。 */
export const tunnelBlocks = (track: Track): Matrix4[] => {
  const { main } = track;
  const { from, length, half } = frameOf(track);
  const rng = new Rng(77);
  const rings = Math.floor(length / RING);
  const section = profile(half);
  const blocks: Matrix4[] = [];
  const at = new Vector3();
  const [right, up, heading, normal, tangent, forward] = Array.from({ length: 6 }, () => new Vector3());
  for (let ring = 0; ring <= rings; ring++) {
    const s = from + ring * RING;
    const yaw = main.yawAt(s);
    const index = main.indexAt(s);
    right.set(-Math.cos(yaw), 0, Math.sin(yaw));
    // 整圈石塊垂直於路面坡度，下坡時才不會變成階梯
    const slope = (main.py[main.wrapIndex(index + 1)] - main.py[main.wrapIndex(index - 1)]) / (main.step * 2);
    heading.set(Math.sin(yaw), slope, Math.cos(yaw)).normalize();
    up.crossVectors(right, heading);
    const isPortal = ring === 0 || ring === rings;
    const isRib = ring % RIB_EVERY === 0;
    const inset = isPortal || isRib ? RIB_INSET : rng.range(0, 0.12);
    const thickness = isPortal ? PORTAL_THICKNESS : THICKNESS + inset;
    for (const point of section) {
      // 邊緣以亂數參差，看起來像崩落而不是挖洞
      if (!isPortal && holeDepth(ring * RING, point.arc, length) < 1 + rng.range(-0.22, 0.12)) continue;
      normal.copy(right).multiplyScalar(point.nx).addScaledVector(up, point.ny);
      tangent.copy(right).multiplyScalar(-point.ny).addScaledVector(up, point.nx);
      forward.crossVectors(normal, tangent);
      const out = thickness / 2 - inset;
      at.set(main.px[index], main.py[index] + main.bank[index] * point.x, main.pz[index]).addScaledVector(up, point.y).addScaledVector(right, point.x).addScaledVector(normal, out);
      // 外側彎道間距較大，石塊略為加長以免露出縫隙
      const long = RING * (1 + Math.abs(main.curvature[index]) * half) * 1.02;
      const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(normal, tangent, forward));
      blocks.push(new Matrix4().compose(at.clone(), rotation, new Vector3(thickness, COURSE * (point.ny > 0 ? 1.1 : 1), long)));
    }
  }
  return blocks;
};

/** 各破口中心的世界座標，供光束與氣泡對位。 */
export const tunnelOpenings = (track: Track): Vector3[] => {
  const { main } = track;
  const { from, length, half } = frameOf(track);
  const section = profile(half);
  return OPENINGS.map(({ along, arc }) => {
    const point = section.reduce((best, p) => (Math.abs(p.arc - arc) < Math.abs(best.arc - arc) ? p : best));
    const at = new Vector3();
    main.pointAt(from + along * length, point.x, at);
    return at.setY(at.y + point.y);
  });
};

/** 該位置是否落在隧道範圍內（含牆體厚度）。 */
export const isInTunnel = (track: Track, x: number, z: number): boolean => {
  const { from, length, half } = frameOf(track);
  const cursor = { index: 0, u: 0, s: 0, lateral: 0, distSq: 0 };
  track.main.project(x, z, 0, Infinity, cursor);
  return cursor.s > from - RING && cursor.s < from + length + RING && Math.abs(cursor.lateral) < half + PORTAL_THICKNESS;
};

/** 橫跨路面的半塌長廊，光線與氣泡由頂部破口進出。 */
export const addTunnel = (ctx: SceneryContext): void => {
  const blocks = tunnelBlocks(ctx.track);
  const rng = new Rng(78);
  const stone = new GeoBuilder().add(box(1, 1, 1, 0.045, 1), '#ffffff').build();
  const mesh = new InstancedMesh(stone, createSunkenMaterial('rock'), blocks.length);
  blocks.forEach((matrix, i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, new Color(rng.pick(TONES)));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  ctx.group.add(mesh);
};
