import type { BufferGeometry } from 'three';
import { ball, box, cylinder, GeoBuilder, lathe, torus } from '../geometry';

export const WHITE = '#e9edf3';
export const GREY = '#9aa5b5';
export const DARK = '#3c4657';
const ORANGE = '#ff7a2a';
const LIT = '#ffe3a8';
const ALONG_X: [number, number, number] = [0, 0, Math.PI / 2];

/** 居住艙：圓筒艙體、環箍、對接口與天線；長軸為 x。 */
export const habitat = (): BufferGeometry => {
  const builder = new GeoBuilder().add(cylinder(3.6, 3.6, 13, 28), WHITE, { rot: ALONG_X });
  for (const x of [-6.6, 6.6]) builder.add(cylinder(x > 0 ? 2.2 : 3.6, x > 0 ? 3.6 : 2.2, 1.8, 28), GREY, { at: [x + Math.sign(x) * 0.8, 0, 0], rot: ALONG_X });
  for (const x of [-5.4, -1.8, 1.8, 5.4]) builder.add(torus(3.62, 0.17), x === 1.8 ? ORANGE : GREY, { at: [x, 0, 0], rot: [0, Math.PI / 2, 0] });
  builder.add(cylinder(1.5, 1.5, 2.2, 20), DARK, { at: [9, 0, 0], rot: ALONG_X }).add(torus(1.55, 0.2), ORANGE, { at: [10, 0, 0], rot: [0, Math.PI / 2, 0] });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    builder.add(box(3, 0.35, 1.9, 0.1), i % 2 ? GREY : WHITE, { at: [-3.6 + (i % 3) * 3.6, Math.sin(a) * 3.62, Math.cos(a) * 3.62], rot: [-a + Math.PI / 2, 0, 0] });
  }
  builder.add(cylinder(0.08, 0.08, 5, 6), GREY, { at: [-4, 5.6, 0] }).add(lathe([[0.01, 0], [1, 0.22], [1.7, 0.75], [1.62, 0.8], [0.01, 0.12]], 24), WHITE, { at: [-4, 7.6, 0], rot: [0.9, 0, 0.3] });
  return builder.build();
};

/** 居住艙的舷窗，另以發光材質繪製。 */
export const habitatWindows = (): BufferGeometry => {
  const builder = new GeoBuilder();
  for (const side of [-1, 1]) for (let i = 0; i < 7; i++) if (i !== 3) builder.add(box(0.9, 0.62, 0.16, 0.12), LIT, { at: [-4.8 + i * 1.6, 0.9, side * 3.54], rot: [-side * 0.25, 0, 0] });
  return builder.build();
};

/** 太陽能翼：深藍電池片與金色骨架，長軸為 x。 */
export const solarWing = (): BufferGeometry => {
  const builder = new GeoBuilder().add(cylinder(0.3, 0.3, 36, 10), GREY, { rot: ALONG_X });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = side * (4.6 + i * 3.3);
      builder.add(box(3, 0.09, 10.5, 0.03), '#16264f', { at: [x, 0, 0] });
      for (const z of [-3.9, -1.3, 1.3, 3.9]) builder.add(box(2.9, 0.12, 0.07, 0.02), '#5f7fc4', { at: [x, 0.01, z] });
      builder.add(box(0.08, 0.13, 10.5, 0.02), '#5f7fc4', { at: [x, 0.01, 0] }).add(box(0.12, 0.2, 10.7, 0.03), '#c9a24a', { at: [x + side * 1.6, 0, 0] });
    }
  }
  return builder.add(ball(1, 14), WHITE).add(cylinder(0.45, 0.6, 9, 12), GREY, { at: [0, -4.6, 0] }).build();
};

/** 旋轉居住環：外圈、輻條與中央軸心；軸向為 z。 */
export const habitatWheel = (radius: number): BufferGeometry => {
  const builder = new GeoBuilder();
  const segments = 30;
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const length = ((Math.PI * 2 * radius) / segments) * 0.97;
    builder.add(box(length, 5.4, 6.4, 1.3, 3), i % 5 === 0 ? GREY : WHITE, { at: [Math.cos(a) * radius, Math.sin(a) * radius, 0], rot: [0, 0, a + Math.PI / 2] });
    if (i % 5 === 0) builder.add(box(length * 0.5, 0.4, 6.7, 0.1), ORANGE, { at: [Math.cos(a) * (radius + 2.6), Math.sin(a) * (radius + 2.6), 0], rot: [0, 0, a + Math.PI / 2] });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    builder.add(cylinder(0.9, 1.2, radius - 6, 12), i % 2 ? WHITE : GREY, { at: [(Math.cos(a) * radius) / 2, (Math.sin(a) * radius) / 2, 0], rot: [0, 0, a + Math.PI / 2] });
  }
  return builder.add(cylinder(6, 6, 17, 28), WHITE, { rot: [Math.PI / 2, 0, 0] }).add(cylinder(3.4, 4.6, 5, 24), DARK, { at: [0, 0, 10.5], rot: [Math.PI / 2, 0, 0] }).add(cylinder(4.6, 3.4, 5, 24), DARK, { at: [0, 0, -10.5], rot: [Math.PI / 2, 0, 0] }).build();
};

export const wheelWindows = (radius: number): BufferGeometry => {
  const builder = new GeoBuilder();
  for (let i = 0; i < 90; i++) {
    if (i % 7 === 0) continue;
    const a = (i / 90) * Math.PI * 2;
    for (const z of [-3.24, 3.24]) builder.add(box(1.5, 0.75, 0.1, 0.04), LIT, { at: [Math.cos(a) * radius, Math.sin(a) * radius, z], rot: [0, 0, a + Math.PI / 2] });
  }
  return builder.build();
};

/** 橋面下的桁架單元；x 為半寬、長 8 公尺。 */
export const deckTruss = (): BufferGeometry => {
  const builder = new GeoBuilder();
  for (const x of [-0.62, 0.62]) {
    builder.add(box(0.035, 0.34, 8, 0.01), WHITE, { at: [x, -0.4, 0] }).add(box(0.03, 0.28, 8, 0.01), GREY, { at: [x * 0.72, -3.1, 0] });
    builder.add(box(0.022, 0.2, 5, 0.01), GREY, { at: [x * 0.86, -1.8, 2], rot: [0.58, 0, 0] }).add(box(0.022, 0.2, 5, 0.01), GREY, { at: [x * 0.86, -1.8, -2], rot: [-0.58, 0, 0] });
  }
  return builder.add(box(1.24, 0.24, 0.3, 0.02), WHITE, { at: [0, -0.4, 0] }).add(box(0.9, 0.24, 0.3, 0.02), GREY, { at: [0, -3.1, 0] }).build();
};
