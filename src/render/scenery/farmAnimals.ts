import { BufferAttribute, Color, Group, Mesh, MeshStandardMaterial, type BufferGeometry } from 'three';
import { bakeOcclusion, ball, box, capsule, cone, cylinder, GeoBuilder } from '../geometry';
import { withGrain } from '../surface';

const WHITE = '#f7f2ea';
const BLACK = '#2a2523';
const PINK = '#e8a9a0';
const HORN = '#d9cdb4';
// 比磚路明亮，遠處才分得出來
const FUR = '#d08f45';
const FUR_DARK = '#7a4c28';
const FUR_LIGHT = '#ffe6b8';
const GRASS = ['#6fc23e', '#8fd651'] as const;

/** 模型以實際尺寸製作，再放大到遊戲中看得清楚的大小。 */
const COW_SCALE = 1.45;
export const GROUNDHOG_SCALE = 2.6;
const MOUND_SCALE = 2.5;

export interface CowModel {
  readonly root: Group;
  readonly head: Group;
  /** 左前、右前、左後、右後；轉軸在肩與髖。 */
  readonly legs: readonly Group[];
  readonly tail: Group;
}

/** 荷蘭乳牛的黑色斑塊：以低頻起伏決定，左右不對稱。 */
const paintPatches = (geometry: BufferGeometry): BufferGeometry => {
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color') as BufferAttribute;
  const dark = new Color(BLACK);
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const field = Math.sin(z * 3.1 + x * 2.3 + 0.6) + Math.sin(y * 4.3 - z * 1.7 + x * 3.4) * 0.8 + Math.sin(x * 5.2 + y * 2.1) * 0.35;
    if (field > 0.35 && y > 0.5) color.setXYZ(i, dark.r, dark.g, dark.b);
  }
  return geometry;
};

const cowBody = (): BufferGeometry => paintPatches(new GeoBuilder()
  // 圓滾滾的身體：肚子一個大球，前胸略窄
  .add(ball(1, 48), WHITE, { at: [0, 0.82, -0.14], scale: [0.52, 0.48, 0.66] })
  .add(ball(1, 40), WHITE, { at: [0, 0.86, 0.3], scale: [0.42, 0.42, 0.4] })
  .build());

const cowTrimmings = (): BufferGeometry => {
  const builder = new GeoBuilder().add(ball(0.2, 14), PINK, { at: [0, 0.4, -0.36], scale: [1, 0.7, 1.1] });
  for (const x of [-0.08, 0.08]) for (const z of [-0.44, -0.28]) builder.add(ball(0.035, 8), PINK, { at: [x, 0.27, z] });
  return builder
    // 紅項圈與鈴鐺
    .add(cylinder(0.335, 0.345, 0.09, 24), '#d8343c', { at: [0, 0.99, 0.58], rot: [1.15, 0, 0] })
    .add(ball(0.095, 14), '#ffc93c', { at: [0, 0.67, 0.78] })
    .add(ball(0.03, 8), '#5a4210', { at: [0, 0.6, 0.83] })
    .build();
};

const cowHead = (): BufferGeometry => new GeoBuilder()
  .add(ball(1, 28), WHITE, { at: [0, 0.06, 0.12], scale: [0.36, 0.34, 0.32] })
  // 一隻眼睛周圍有黑斑
  .add(ball(1, 20), BLACK, { at: [0.17, 0.13, 0.2], scale: [0.185, 0.2, 0.235] })
  .add(ball(1, 22), PINK, { at: [0, -0.1, 0.36], scale: [0.27, 0.17, 0.17] })
  .addMirrored(() => ball(1, 8), '#a8605c', { at: [0.1, -0.06, 0.515], scale: [0.032, 0.042, 0.022] })
  .addMirrored(() => ball(1, 14), '#ffffff', { at: [0.17, 0.12, 0.385], scale: [0.088, 0.1, 0.06] })
  .addMirrored(() => ball(1, 14), '#17110e', { at: [0.165, 0.115, 0.42], scale: [0.062, 0.078, 0.045] })
  .addMirrored(() => ball(0.022, 8), '#ffffff', { at: [0.185, 0.15, 0.46] })
  .addMirrored(() => ball(1, 14), BLACK, { at: [0.43, 0.12, 0.08], rot: [0, 0, -0.35], scale: [0.17, 0.085, 0.05] })
  .addMirrored(() => ball(1, 12), PINK, { at: [0.44, 0.115, 0.115], rot: [0, 0, -0.35], scale: [0.11, 0.05, 0.025] })
  .addMirrored(() => cone(0.055, 0.17, 10), HORN, { at: [0.17, 0.42, 0.1], rot: [0, 0, -0.35] })
  .build();

const cowLeg = (): BufferGeometry => bakeOcclusion(new GeoBuilder()
  .add(capsule(0.145, 0.2), WHITE, { at: [0, -0.16, 0] })
  .add(cylinder(0.15, 0.165, 0.13, 14), '#3a322c', { at: [0, -0.435, 0] }).build(), -0.5, 0.1, 0.72);

/** 乳牛：局部 +z 為前方，腳底在 y=0。 */
export const createCow = (): CowModel => {
  const hide = withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 'cloth');
  const mesh = (geometry: BufferGeometry): Mesh => {
    const part = new Mesh(geometry, hide);
    part.castShadow = true;
    part.receiveShadow = true;
    return part;
  };
  const root = new Group();
  root.add(mesh(bakeOcclusion(cowBody(), 0.32, 1.2, 0.65)), mesh(cowTrimmings()));
  const head = new Group();
  head.position.set(0, 1.2, 0.66);
  head.add(mesh(cowHead()));
  const legs = [[0.24, 0.3], [-0.24, 0.3], [0.26, -0.5], [-0.26, -0.5]].map(([x, z]) => {
    const leg = new Group();
    leg.position.set(x, 0.5, z);
    leg.add(mesh(cowLeg()));
    return leg;
  });
  const tail = new Group();
  tail.position.set(0, 0.98, -0.76);
  tail.add(mesh(new GeoBuilder().add(cylinder(0.035, 0.028, 0.42, 8), WHITE, { at: [0, -0.21, 0] }).add(ball(1, 12), BLACK, { at: [0, -0.48, 0], scale: [0.08, 0.13, 0.08] }).build()));
  root.add(head, ...legs, tail);
  root.scale.setScalar(COW_SCALE);
  return { root, head, legs, tail };
};

/** 站立張望的土撥鼠；局部 +z 為前方，腳底在 y=0。 */
export const createGroundhog = (): Mesh => {
  const geometry = new GeoBuilder()
    // 圓肚子接大頭，幾乎看不到脖子
    .add(ball(1, 26), FUR, { at: [0, 0.18, 0], scale: [0.2, 0.2, 0.185] })
    .add(ball(1, 22), FUR_LIGHT, { at: [0, 0.165, 0.055], scale: [0.15, 0.165, 0.15] })
    .add(ball(1, 26), FUR, { at: [0, 0.4, 0.015], scale: [0.18, 0.155, 0.16] })
    .addMirrored(() => ball(1, 16), FUR_LIGHT, { at: [0.05, 0.35, 0.135], scale: [0.072, 0.058, 0.06] })
    .add(ball(1, 12), BLACK, { at: [0, 0.392, 0.188], scale: [0.034, 0.025, 0.022] })
    .addMirrored(() => box(0.026, 0.055, 0.014, 0.005), '#fffaf0', { at: [0.0145, 0.298, 0.178] })
    .addMirrored(() => ball(1, 14), '#120d0a', { at: [0.083, 0.432, 0.142], scale: [0.034, 0.042, 0.026] })
    .addMirrored(() => ball(0.012, 8), '#ffffff', { at: [0.092, 0.45, 0.165] })
    .addMirrored(() => ball(1, 10), '#f2a08c', { at: [0.132, 0.372, 0.112], scale: [0.03, 0.02, 0.022] })
    .addMirrored(() => ball(1, 14), FUR_DARK, { at: [0.125, 0.53, 0], scale: [0.05, 0.05, 0.026] })
    .addMirrored(() => ball(1, 10), '#f2a08c', { at: [0.125, 0.528, 0.018], scale: [0.03, 0.03, 0.014] })
    .addMirrored(() => capsule(0.036, 0.07), FUR_DARK, { at: [0.15, 0.24, 0.12], rot: [-0.9, 0, -0.6] })
    .build();
  const mesh = new Mesh(bakeOcclusion(geometry, 0, 0.5, 0.7).scale(GROUNDHOG_SCALE, GROUNDHOG_SCALE, GROUNDHOG_SCALE), withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 'fur'));
  mesh.castShadow = true;
  return mesh;
};

/** 洞口周圍翻起的土堆，外圍有一圈被頂起的草；中央為深色洞口。 */
export const createMound = (): Mesh => {
  const builder = new GeoBuilder().add(cylinder(0.27, 0.62, 0.15, 22), '#7d5a3c', { at: [0, 0.055, 0] }).add(cylinder(0.225, 0.225, 0.02, 18), '#20150d', { at: [0, 0.125, 0] });
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const r = 0.29 + ((i * 37) % 10) * 0.045;
    builder.add(ball(0.04 + ((i * 13) % 5) * 0.012, 6), i % 3 ? '#8a6644' : '#6b4a30', { at: [Math.cos(a) * r, 0.15 - r * 0.17, Math.sin(a) * r], rot: [a, a, 0] });
  }
  for (let i = 0; i < 30; i++) {
    const a = i * 2.4 + 0.5;
    const r = 0.52 + ((i * 29) % 10) * 0.014;
    builder.add(cone(0.035, 0.2 + ((i * 17) % 5) * 0.025, 5), GRASS[i % 2], { at: [Math.cos(a) * r, 0.1, Math.sin(a) * r], rot: [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5] });
  }
  const mesh = new Mesh(builder.build().scale(MOUND_SCALE, MOUND_SCALE, MOUND_SCALE), withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 'ground'));
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
};
