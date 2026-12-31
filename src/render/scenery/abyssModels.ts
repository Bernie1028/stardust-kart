import type { BufferGeometry } from 'three';
import { BufferAttribute, BufferGeometry as Geometry, Color, SphereGeometry } from 'three';
import { smoothstep } from '../../core/math';
import { Rng } from '../../core/Rng';
import { bakeOcclusion, box, capsule, cone, cylinder, GeoBuilder, lathe, torus } from '../geometry';
import { paintTop } from './common';

const STONE = '#a9b3a2';
const WORN = '#8c9a8c';
const MOSS = '#4f7d62';

const weathered = (builder: GeoBuilder, height: number): BufferGeometry => {
  const geometry = builder.build();
  paintTop(geometry, MOSS);
  return bakeOcclusion(geometry, 0, height, 0.5);
};

/** 帶凹槽的石柱；broken 決定殘存的高度比例。 */
export const templeColumn = (height: number, broken: number): BufferGeometry => {
  const builder = new GeoBuilder().add(box(3.1, 0.7, 3.1, 0.12), WORN, { at: [0, 0.2, 0] }).add(cylinder(1.25, 1.4, 0.5, 20), STONE, { at: [0, 0.75, 0] });
  const drums = Math.max(1, Math.round((height * broken) / 2));
  for (let i = 0; i < drums; i++) {
    const t = i / Math.max(1, height / 2);
    const r = 1.08 - t * 0.2;
    const y = 2 + i * 2;
    builder.add(cylinder(r * 0.93, r * 0.95, 1.96, 20), i % 2 ? STONE : WORN, { at: [Math.sin(i * 4.1) * 0.05, y, Math.cos(i * 2.7) * 0.05], rot: [0, i * 0.4, 0] });
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + i * 0.4;
      builder.add(box(0.17, 1.9, 0.17, 0.05), STONE, { at: [Math.cos(a) * r * 0.95, y, Math.sin(a) * r * 0.95], rot: [0, -a, 0] });
    }
  }
  if (broken >= 1) {
    const top = drums * 2 + 1.2;
    builder.add(cylinder(1.5, 0.95, 0.7, 20), STONE, { at: [0, top, 0] }).add(box(3.2, 0.7, 3.2, 0.1), WORN, { at: [0, top + 0.7, 0] });
  } else {
    builder.add(cone(0.85, 0.9, 7), WORN, { at: [0.15, drums * 2 + 1.3, 0.1], rot: [0.25, 0.5, 0.2] });
  }
  return weathered(builder, height * 0.6);
};

/** 倒臥的柱身與散落石鼓。 */
export const fallenColumn = (): BufferGeometry => {
  const builder = new GeoBuilder();
  for (let i = 0; i < 5; i++) builder.add(cylinder(0.95, 0.98, 1.95, 18), i % 2 ? STONE : WORN, { at: [i * 2.25 - 4 + (i > 3 ? 0.9 : 0), 0.65, i > 3 ? 1 : Math.sin(i) * 0.12], rot: [0, i > 3 ? 0.7 : 0, Math.PI / 2] });
  return weathered(builder, 2);
};

const bump = (offset: number, width: number): number => Math.exp(-((offset / width) ** 2));

/** 臉部起伏（公尺）。x、y 為頭部球面上的方向，臉朝 +z。 */
const faceRelief = (x: number, y: number): number => {
  const side = Math.abs(x);
  const noseLength = smoothstep(0.24, -0.2, y) * smoothstep(-0.31, -0.23, y);
  return 0.55 * bump(y - 0.25, 0.07) * bump(x, 0.5)
    - 0.95 * bump(side - 0.29, 0.14) * bump(y - 0.09, 0.09) + 0.55 * bump(side - 0.29, 0.085) * bump(y - 0.075, 0.05)
    + 1.55 * noseLength * bump(x, 0.07 + 0.06 * smoothstep(-0.05, -0.25, y))
    + 0.35 * bump(side - 0.45, 0.17) * bump(y + 0.13, 0.13)
    + 0.5 * bump(y + 0.4, 0.045) * bump(x, 0.2) + 0.55 * bump(y + 0.53, 0.05) * bump(x, 0.17) - 0.3 * bump(y + 0.465, 0.02) * bump(x, 0.22)
    + 0.95 * bump(x, 0.22) * bump(y + 0.8, 0.12);
};

/** 一體成形的頭部：五官由球面起伏雕出，沒有拼接的零件。 */
const sculptedHead = (): BufferGeometry => {
  const geometry = new SphereGeometry(1, 96, 72);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const relief = z > 0 ? faceRelief(x, y) * smoothstep(0.05, 0.45, z) : 0;
    const jaw = 1 - 0.3 * smoothstep(-0.15, -1, y);
    position.setXYZ(i, x * (4.3 * jaw + relief * 0.2), y * 5.9, z * (4.8 * (0.35 * jaw + 0.65)) + relief);
  }
  geometry.computeVertexNormals();
  return geometry;
};

/** 巨像的頭：半埋在沙中，戴著冠冕。 */
export const colossusHead = (): BufferGeometry => {
  const builder = new GeoBuilder().add(sculptedHead(), STONE, { at: [0, 6, 0] }).add(cylinder(2.4, 3.2, 4, 24), WORN, { at: [0, -0.6, -0.5] });
  for (const x of [-4.2, 4.2]) builder.add(torus(0.85, 0.3), WORN, { at: [x, 6.1, -0.3], rot: [0, 0.45 * Math.sign(x), 0], scale: [0.7, 1.35, 1] });
  // 冠冕：束帶加上部分斷裂的尖角
  builder.add(cylinder(4.5, 4.55, 1.3, 28), WORN, { at: [0, 9.3, 0], scale: [0.98, 1, 1.08] });
  [1, 0.9, 0.35, 1, 0.75, 1, 0.2, 0.95, 1].forEach((h, i) => {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    builder.add(cone(0.85, 3.6 * h, 5), STONE, { at: [Math.cos(a) * 4.15, 9.9 + 1.8 * h, Math.sin(a) * 4.5], rot: [Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22] });
  });
  // 臉部不長青苔，以免五官變得斑駁難辨
  return bakeOcclusion(builder.build(), 0, 7, 0.5);
};

/** 從沙中伸出的巨手。 */
export const colossusHand = (): BufferGeometry => {
  const builder = new GeoBuilder().add(cylinder(1.8, 2.3, 5, 18), STONE, { at: [0, 1.2, 0], scale: [1.1, 1, 0.8] }).add(box(4.8, 4.6, 1.9, 0.7, 4), STONE, { at: [0, 5.4, 0] })
    .add(torus(2.2, 0.35), WORN, { at: [0, 2.6, 0], rot: [Math.PI / 2, 0, 0], scale: [1.05, 0.8, 1] });
  [[-1.8, 3.1, -0.14], [-0.6, 3.8, -0.03], [0.65, 3.5, 0.06], [1.85, 1.2, 0.16]].forEach(([x, length, lean], i) => {
    builder.add(capsule(0.55, length * 0.5), STONE, { at: [x - lean * 2, 8, 0.1], rot: [0.12, 0, -lean] });
    if (i < 3) builder.add(capsule(0.48, length * 0.42), STONE, { at: [x + lean * 1.4, 8 + length * 0.68, 0.62], rot: [0.42, 0, -lean] });
  });
  builder.add(capsule(0.62, 1.7), STONE, { at: [-2.95, 5.8, 0.4], rot: [0.2, 0, 0.85] });
  return weathered(builder, 6);
};

/** 橫跨路面的石拱門殘跡，span 為內側淨寬。 */
export const templeGate = (span: number): BufferGeometry => {
  const builder = new GeoBuilder();
  for (const side of [-1, 1]) {
    const x = side * (span / 2 + 1.9);
    builder.add(box(3.8, 1.4, 4.6, 0.2), WORN, { at: [x, 0.2, 0] });
    for (let i = 0; i < 6; i++) builder.add(box(3 - (i % 2) * 0.16, 1.9, 3.6 - (i % 2) * 0.16, 0.16), i % 2 ? STONE : WORN, { at: [x + Math.sin(i * 3 + side) * 0.08, 1.8 + i * 1.92, 0] });
    builder.add(box(4, 0.8, 4.6, 0.16), WORN, { at: [x, 13.3, 0] });
  }
  // 門楣中間斷裂，一端下垂
  builder.add(box(span * 0.62, 2.1, 3.4, 0.2), STONE, { at: [-span * 0.27, 14.7, 0] }).add(box(span * 0.36, 2.1, 3.4, 0.2), STONE, { at: [span * 0.41, 14.6, 0.1], rot: [0, 0.03, -0.045] });
  for (let i = 0; i < 9; i++) if (i !== 5) builder.add(box(1.1, 1.1, 0.3, 0.08), WORN, { at: [(i - 4) * (span / 8.4), 14.7 + (i > 5 ? -0.12 : 0), 1.78] });
  builder.add(box(span * 0.5, 0.8, 4, 0.14), WORN, { at: [-span * 0.3, 16.1, 0] });
  return weathered(builder, 8);
};

/** 海帶：成束的長葉片，隨水流大幅搖擺；材質需為雙面。 */
export const kelp = (seed: number, base: string, tip: string): BufferGeometry => {
  const rng = new Rng(seed);
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const [from, to] = [new Color(base), new Color(tip)];
  const SEGMENTS = 8;
  for (let blade = 0; blade < 7; blade++) {
    const [x, z, height, turn] = [rng.range(-0.7, 0.7), rng.range(-0.7, 0.7), rng.range(4.5, 9), rng.range(0, 3.1)];
    const ribbon = (t: number): { c: [number, number, number]; w: number } => ({
      c: [x + Math.sin(t * 5 + blade) * 0.22, t * height, z + Math.cos(t * 4 + blade) * 0.22], w: 0.34 * Math.sin(Math.min(1, t * 0.95 + 0.14) * Math.PI) ** 0.6 + 0.02,
    });
    for (let i = 0; i < SEGMENTS; i++) {
      const [a, b] = [ribbon(i / SEGMENTS), ribbon((i + 1) / SEGMENTS)];
      const point = ({ c, w }: typeof a, side: number, twist: number): number[] => [c[0] + Math.cos(turn + twist) * w * side, c[1], c[2] + Math.sin(turn + twist) * w * side];
      const [t0, t1] = [i * 0.24, (i + 1) * 0.24];
      const quad = [point(a, -1, t0), point(a, 1, t0), point(b, 1, t1), point(a, -1, t0), point(b, 1, t1), point(b, -1, t1)];
      quad.forEach((p, k) => {
        position.push(...p);
        normal.push(-Math.sin(turn), 0.5, Math.cos(turn));
        const tone = from.clone().lerp(to, (k === 0 || k === 1 || k === 3 ? i : i + 1) / SEGMENTS);
        color.push(tone.r, tone.g, tone.b);
      });
    }
  }
  const geometry = new Geometry();
  for (const [name, list] of [['position', position], ['normal', normal], ['color', color]] as const) geometry.setAttribute(name, new BufferAttribute(new Float32Array(list), 3));
  return geometry;
};

/** 扇形與管狀的珊瑚群。 */
export const coralCluster = (seed: number, tones: readonly string[]): BufferGeometry => {
  const rng = new Rng(seed);
  const builder = new GeoBuilder();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const d = 0.25 + (i / 9) * 0.95;
    const h = rng.range(0.7, 1.9) * (1.25 - d * 0.5);
    const tone = tones[i % tones.length];
    const lean: [number, number, number] = [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35];
    builder.add(cylinder(0.17, 0.11, h, 8), tone, { at: [Math.cos(a) * d, h / 2, Math.sin(a) * d], rot: lean });
    builder.add(lathe([[0.1, 0], [0.2, 0.1], [0.22, 0.2], [0.13, 0.17], [0.01, 0.02]], 9), new Color(tone).lerp(new Color('#ffffff'), 0.35), { at: [Math.cos(a) * (d + h * 0.17), h * 0.95, Math.sin(a) * (d + h * 0.17)], rot: lean });
  }
  return bakeOcclusion(builder.build(), 0, 1.6, 0.45);
};
