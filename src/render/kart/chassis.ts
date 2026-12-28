import { TorusGeometry, type BufferGeometry } from 'three';
import type { CharacterDef, KartStyle } from '../../data/types';
import { bakeOcclusion, ball, box, capsule, cylinder, GeoBuilder, lathe, profile, ring, torus } from '../geometry';

/** 車身分成三種材質：烤漆、霧面零件、發光件。 */
export interface ChassisGeometry {
  readonly paint: BufferGeometry;
  readonly matte: BufferGeometry;
  readonly glow: BufferGeometry;
  readonly wheel: BufferGeometry;
  readonly wheels: readonly WheelMount[];
  /** 排氣管出口，火焰與煙霧從這裡噴出。 */
  readonly exhausts: readonly (readonly [number, number, number])[];
}

export interface WheelMount {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly front: boolean;
}

const DARK = '#20232e';
const METAL = '#9aa3b5';
const EXHAUST: readonly (readonly [number, number, number])[] = [[0.3, 0.52, -1.22], [-0.3, 0.52, -1.22]];

interface StyleParts {
  readonly wheels: { readonly track: number; readonly frontZ: number; readonly rearZ: number; readonly front: number; readonly rear: number };
  build(paint: GeoBuilder, matte: GeoBuilder, body: string, trim: string): void;
}

const STYLES: Readonly<Record<KartStyle, StyleParts>> = {
  classic: {
    wheels: { track: 0.78, frontZ: 0.78, rearZ: -0.72, front: 0.33, rear: 0.38 },
    build: (paint, matte, body, trim) => {
      paint.add(profile([[-0.98, 0.26], [-1.0, 0.62], [-0.62, 0.72], [-0.4, 0.42], [0.34, 0.4], [0.5, 0.62], [0.96, 0.54], [1.26, 0.36], [1.24, 0.24]], 0.82, 0.1), body);
      paint.addMirrored(() => capsule(0.19, 0.72), body, { at: [0.54, 0.36, 0.02], rot: [Math.PI / 2, 0, 0], scale: [0.8, 1, 1] });
      paint.add(box(0.3, 0.05, 0.8, 0.03), trim, { at: [0, 0.64, 0.82], rot: [0.2, 0, 0] });
      paint.add(capsule(0.12, 0.95), trim, { at: [0, 0.32, 1.24], rot: [0, 0, Math.PI / 2] });
      paint.add(box(1.25, 0.07, 0.34, 0.03), trim, { at: [0, 1.08, -0.98], rot: [-0.18, 0, 0] });
      matte.addMirrored(() => box(0.06, 0.42, 0.14, 0.02), DARK, { at: [0.42, 0.86, -0.95] });
    },
  },
  wedge: {
    wheels: { track: 0.82, frontZ: 0.86, rearZ: -0.76, front: 0.31, rear: 0.4 },
    build: (paint, matte, body, trim) => {
      paint.add(profile([[-1.08, 0.3], [-1.12, 0.66], [-0.5, 0.66], [-0.38, 0.38], [0.3, 0.36], [0.44, 0.54], [1.5, 0.24], [1.5, 0.18], [-0.9, 0.2]], 0.78, 0.08), body);
      paint.addMirrored(() => profile([[-0.62, 0.2], [-0.66, 0.54], [0.12, 0.48], [0.42, 0.22]], 0.26, 0.06), trim, { at: [0.55, 0, 0] });
      paint.add(box(1.5, 0.05, 0.36, 0.02), trim, { at: [0, 0.2, 1.42] });
      paint.addMirrored(() => box(0.05, 0.2, 0.4, 0.02), body, { at: [0.75, 0.28, 1.42] });
      paint.add(box(1.5, 0.06, 0.42, 0.02), body, { at: [0, 1.06, -1.06], rot: [-0.24, 0, 0] });
      paint.addMirrored(() => box(0.05, 0.34, 0.5, 0.02), trim, { at: [0.76, 1.02, -1.06] });
      matte.addMirrored(() => box(0.07, 0.44, 0.16, 0.02), DARK, { at: [0.34, 0.84, -1.0] });
    },
  },
  buggy: {
    wheels: { track: 0.86, frontZ: 0.76, rearZ: -0.72, front: 0.42, rear: 0.48 },
    build: (paint, matte, body, trim) => {
      paint.add(profile([[-0.92, 0.36], [-0.95, 0.74], [-0.55, 0.78], [-0.4, 0.5], [0.34, 0.48], [0.46, 0.74], [1.0, 0.7], [1.12, 0.52], [1.05, 0.34]], 0.88, 0.09), body);
      paint.addMirrored(() => box(0.36, 0.1, 0.72, 0.05), trim, { at: [0.86, 0.95, 0.76] });
      paint.addMirrored(() => box(0.4, 0.1, 0.8, 0.05), trim, { at: [0.86, 1.05, -0.72] });
      matte.add(torus(0.46, 0.045, Math.PI), METAL, { at: [0, 1.05, -0.62], scale: [1, 1.35, 1] });
      matte.addMirrored(() => cylinder(0.04, 0.04, 0.85, 8), METAL, { at: [0.46, 0.76, -0.62] });
      matte.add(capsule(0.07, 1.0), METAL, { at: [0, 0.62, 1.2], rot: [0, 0, Math.PI / 2] }).add(capsule(0.07, 0.9), METAL, { at: [0, 0.4, 1.24], rot: [0, 0, Math.PI / 2] });
      matte.addMirrored(() => cylinder(0.05, 0.05, 0.3, 8), METAL, { at: [0.36, 0.5, 1.2] });
    },
  },
};

const wheelGeometry = (rim: string): BufferGeometry => {
  const tread: [number, number][] = [[0.52, -0.42], [0.9, -0.42], [1, -0.3], [1, 0.3], [0.9, 0.42], [0.52, 0.42]];
  const builder = new GeoBuilder().add(lathe(tread, 24), DARK, { rot: [0, 0, Math.PI / 2], scale: [1, 0.8, 1] });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    builder.add(box(0.56, 0.07, 0.12, 0.02, 1), '#2c303d', { at: [0, Math.cos(a) * 0.99, Math.sin(a) * 0.99], rot: [a, 0, 0] });
  }
  // 胎壁色環與煞車碟盤
  builder.addMirrored(() => new TorusGeometry(0.77, 0.022, 4, 24), rim, { at: [0.33, 0, 0], rot: [0, Math.PI / 2, 0] });
  builder.addMirrored(() => cylinder(0.44, 0.44, 0.03, 20), '#6d7588', { at: [0.255, 0, 0], rot: [0, 0, Math.PI / 2] });
  builder.add(cylinder(0.56, 0.56, 0.5, 20), rim, { rot: [0, 0, Math.PI / 2] }).add(cylinder(0.2, 0.2, 0.66, 12), '#f4f6fb', { rot: [0, 0, Math.PI / 2] });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    builder.addMirrored(() => box(0.05, 0.34, 0.12, 0.02, 1), '#f4f6fb', { at: [0.26, Math.cos(a) * 0.36, Math.sin(a) * 0.36], rot: [a, 0, 0] });
  }
  return builder.build();
};

/** 各車型共用的機械細節：進氣喇叭、後保桿、擴散器與前格柵。 */
const addMechanicalDetails = (paint: GeoBuilder, matte: GeoBuilder, character: CharacterDef): void => {
  paint.addMirrored(() => lathe([[0.05, 0], [0.055, 0.12], [0.09, 0.2], [0.1, 0.2], [0.065, 0.1]], 16), '#e6eaf3', { at: [0.13, 0.84, -0.8] });
  paint.add(capsule(0.045, 0.95), '#c7cede', { at: [0, 0.36, -1.2], rot: [0, 0, Math.PI / 2] });
  matte.addMirrored(() => box(0.06, 0.16, 0.22, 0.02), METAL, { at: [0.34, 0.36, -1.1] });
  for (const x of [-0.24, 0, 0.24]) matte.add(box(0.035, 0.13, 0.34, 0.01, 1), DARK, { at: [x, 0.2, -1.08] });
  for (let i = 0; i < 3; i++) matte.add(box(0.44, 0.03, 0.05, 0.01, 1), DARK, { at: [0, 0.32 + i * 0.055, 1.3 - i * 0.02] });
  // 安全帶扣環與側邊油箱蓋
  matte.addMirrored(() => cylinder(0.055, 0.055, 0.04, 12), character.paintAlt, { at: [0.62, 0.5, -0.18], rot: [0, 0, Math.PI / 2] });
};

/** 車輪內側的避震彈簧。 */
const addSuspension = (matte: GeoBuilder, wheels: StyleParts['wheels'], spring: string): void => {
  for (const z of [wheels.frontZ, wheels.rearZ]) {
    matte.addMirrored(() => cylinder(0.028, 0.028, 0.4, 8), METAL, { at: [wheels.track * 0.66, 0.5, z], rot: [0, 0, 0.75] });
    for (let i = 0; i < 4; i++) {
      const t = (i / 3 - 0.5) * 0.24;
      matte.addMirrored(() => ring(0.05, 0.021), spring, { at: [wheels.track * 0.66 - Math.sin(0.75) * t, 0.5 + Math.cos(0.75) * t, z], rot: [Math.PI / 2, 0.75, 0] });
    }
  }
};

export const buildChassis = (character: CharacterDef): ChassisGeometry => {
  const style = STYLES[character.kart];
  const paint = new GeoBuilder();
  const matte = new GeoBuilder();
  const glow = new GeoBuilder();
  style.build(paint, matte, character.paint, character.paintAlt);

  // 各車型共用：底盤、座椅、引擎、排氣管、方向盤、車燈
  matte.add(box(1.0, 0.12, 2.0, 0.05), DARK, { at: [0, 0.22, 0] });
  matte.add(box(0.62, 0.62, 0.16, 0.07), '#343847', { at: [0, 0.78, -0.48], rot: [-0.16, 0, 0] }).add(box(0.6, 0.14, 0.5, 0.06), '#343847', { at: [0, 0.48, -0.2] });
  matte.addMirrored(() => box(0.1, 0.5, 0.05, 0.02), character.paintAlt, { at: [0.17, 0.82, -0.4], rot: [-0.16, 0, 0] });
  matte.add(box(0.34, 0.16, 0.13, 0.05), '#343847', { at: [0, 1.12, -0.55], rot: [-0.16, 0, 0] });
  matte.add(box(0.62, 0.32, 0.42, 0.06), METAL, { at: [0, 0.68, -0.86] });
  for (let i = 0; i < 4; i++) matte.add(box(0.66, 0.03, 0.38, 0.01, 1), '#5a6274', { at: [0, 0.58 + i * 0.075, -0.86] });
  for (const [x, y, z] of EXHAUST) {
    paint.add(cylinder(0.1, 0.075, 0.46, 16), '#6b7387', { at: [x, y, z + 0.16], rot: [-Math.PI / 2 + 0.12, 0, 0] });
    paint.add(torus(0.1, 0.024), '#4b5366', { at: [x, y + 0.03, z - 0.06] });
    matte.add(cylinder(0.088, 0.088, 0.02, 14), '#0b0c12', { at: [x, y + 0.03, z - 0.07], rot: [Math.PI / 2, 0, 0] });
  }
  matte.add(cylinder(0.03, 0.03, 0.42, 8), METAL, { at: [0, 0.68, 0.42], rot: [-0.95, 0, 0] });
  matte.add(torus(0.2, 0.035), DARK, { at: [0, 0.82, 0.28], rot: [-0.5, 0, 0] });
  addMechanicalDetails(paint, matte, character);
  const { wheels } = style;
  for (const z of [wheels.frontZ, wheels.rearZ]) matte.add(cylinder(0.05, 0.05, wheels.track * 2, 8), METAL, { at: [0, 0.34, z], rot: [0, 0, Math.PI / 2] });
  addSuspension(matte, wheels, character.paintAlt);
  glow.addMirrored(() => ball(0.09, 10), '#fff6d8', { at: [0.3, 0.47, 1.12], scale: [1.2, 0.8, 0.8] });
  glow.addMirrored(() => box(0.26, 0.075, 0.05, 0.02), '#ff2a3a', { at: [0.3, 0.69, -1.09] });

  const mounts = [1, -1].flatMap((side): WheelMount[] => [
    { x: side * wheels.track, z: wheels.frontZ, radius: wheels.front, front: true },
    { x: side * wheels.track, z: wheels.rearZ, radius: wheels.rear, front: false },
  ]);
  return {
    paint: bakeOcclusion(paint.build(), 0.12, 0.62, 0.42), matte: bakeOcclusion(matte.build(), 0.12, 0.85, 0.42), glow: glow.build(), wheel: wheelGeometry(character.paintAlt), wheels: mounts, exhausts: EXHAUST,
  };
};
