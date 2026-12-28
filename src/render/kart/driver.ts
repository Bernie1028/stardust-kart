import { Color, type BufferGeometry } from 'three';
import type { CharacterDef, EarStyle } from '../../data/types';
import { bakeOcclusion, ball, box, capsule, cone, cylinder, GeoBuilder, lathe, torus } from '../geometry';

/** 頭與身體分開，讓頭部能獨立轉向彎道方向。 */
export interface DriverGeometry {
  readonly body: BufferGeometry;
  readonly head: BufferGeometry;
  /** 眼睛、鼻子與護目鏡等會反光的部位，跟著頭部轉動。 */
  readonly headGloss: BufferGeometry;
  /** 頸後隨風飄動的圍巾，原點在頸部。 */
  readonly scarf: BufferGeometry;
}

export const HEAD_HEIGHT = 1.42;
const INK = '#171824';
/** 圍巾飄帶的固定點。 */
export const SCARF_ANCHOR = [0, 1.1, -0.36] as const;

/** 底部圓潤、尖端收圓的耳朵，原點在耳根。 */
const softEar = (radius: number, height: number): BufferGeometry =>
  lathe([[0.001, -radius * 0.5], [radius * 0.9, 0], [radius, height * 0.18], [radius * 0.78, height * 0.5], [radius * 0.38, height * 0.84], [radius * 0.16, height * 0.97], [0.001, height]], 16);

type EarBuilder = (head: GeoBuilder, c: CharacterDef) => void;

/** 每種耳朵 / 頭飾一個函式；新增角色造型時在這裡擴充。 */
const EARS: Readonly<Record<EarStyle, EarBuilder>> = {
  rabbit: (h, c) => {
    h.addMirrored(() => capsule(0.1, 0.46), c.fur, { at: [0.15, 0.66, -0.06], rot: [-0.22, 0, -0.16] });
    h.addMirrored(() => capsule(0.055, 0.36), '#ff9dbb', { at: [0.155, 0.66, 0.02], rot: [-0.22, 0, -0.16] });
  },
  fox: (h, c) => {
    h.addMirrored(() => softEar(0.17, 0.46), c.fur, { at: [0.25, 0.3, -0.02], rot: [0, 0, -0.3], scale: [1, 1, 0.55] });
    h.addMirrored(() => softEar(0.105, 0.32), c.furAlt, { at: [0.255, 0.32, 0.055], rot: [0, 0, -0.3], scale: [1, 1, 0.45] });
    h.addMirrored(() => softEar(0.09, 0.16), INK, { at: [0.33, 0.6, -0.02], rot: [0, 0, -0.3], scale: [1, 1, 0.62] });
    h.addMirrored(() => ball(0.17, 10), c.furAlt, { at: [0.3, -0.1, 0.2], scale: [0.8, 0.9, 0.9] });
  },
  bear: (h, c) => {
    h.addMirrored(() => ball(0.15, 12), c.fur, { at: [0.31, 0.35, 0] });
    h.addMirrored(() => ball(0.09, 10), c.furAlt, { at: [0.32, 0.36, 0.09] });
  },
  cat: (h, c) => {
    h.addMirrored(() => softEar(0.155, 0.38), c.fur, { at: [0.24, 0.29, 0], rot: [0, 0, -0.24], scale: [1, 1, 0.55] });
    h.addMirrored(() => softEar(0.095, 0.26), c.furAlt, { at: [0.245, 0.31, 0.06], rot: [0, 0, -0.24], scale: [1, 1, 0.45] });
    for (const y of [-0.06, -0.12]) h.addMirrored(() => cylinder(0.008, 0.008, 0.3, 4), c.furAlt, { at: [0.42, y, 0.28], rot: [0, 0, 1.45 + y] });
  },
  frog: (h, c) => {
    h.addMirrored(() => ball(0.18, 14), c.fur, { at: [0.22, 0.36, 0.1] });
  },
  antenna: (h, c) => {
    h.add(cylinder(0.025, 0.025, 0.34, 8), '#7b879c', { at: [0, 0.55, 0] }).add(ball(0.08, 10), c.furAlt, { at: [0, 0.75, 0] });
    h.addMirrored(() => cylinder(0.13, 0.13, 0.12, 14), c.furAlt, { at: [0.44, 0, 0], rot: [0, 0, Math.PI / 2] });
  },
  horn: (h, c) => {
    h.add(cone(0.11, 0.42, 10), '#fff4dc', { at: [0, 0.1, 0.56], rot: [0.75, 0, 0] }).add(cone(0.075, 0.2, 10), '#fff4dc', { at: [0, 0.27, 0.42], rot: [0.5, 0, 0] });
    h.addMirrored(() => cone(0.1, 0.24, 8), c.fur, { at: [0.28, 0.4, -0.05], rot: [0, 0, -0.45] });
  },
  crest: (h, c) => {
    for (const [i, r] of [-0.5, 0, 0.5].entries()) h.add(capsule(0.05, 0.2), i === 1 ? c.fur : '#ff9a3c', { at: [r * 0.12, 0.5, -0.03], rot: [-0.3, 0, -r] });
    h.add(cone(0.12, 0.26, 10), '#ff8a2b', { at: [0, -0.06, 0.5], rot: [Math.PI / 2, 0, 0], scale: [1.25, 1, 0.8] });
  },
};

/** 每種動物的尾巴，從座椅側後方伸出，追尾視角也看得到。 */
const TAILS: Readonly<Record<EarStyle, EarBuilder>> = {
  rabbit: (b, c) => b.add(ball(0.17, 12), c.furAlt, { at: [0, 0.72, -0.62] }),
  fox: (b, c) => {
    b.add(capsule(0.12, 0.3), c.fur, { at: [0.36, 0.78, -0.62], rot: [-0.7, 0, -0.5] });
    b.add(ball(0.2, 14), c.fur, { at: [0.5, 1.02, -0.78], scale: [0.9, 1.4, 0.9] });
    b.add(ball(0.145, 12), c.furAlt, { at: [0.55, 1.26, -0.8], scale: [0.85, 1.2, 0.85] });
  },
  bear: (b, c) => b.add(ball(0.13, 10), c.fur, { at: [0, 0.74, -0.6] }),
  cat: (b, c) => {
    b.add(capsule(0.055, 0.36), c.fur, { at: [0.38, 0.84, -0.64], rot: [-0.4, 0, -0.5] });
    b.add(capsule(0.052, 0.28), c.fur, { at: [0.5, 1.14, -0.7], rot: [0, 0, 0.1] });
    b.add(ball(0.075, 10), c.furAlt, { at: [0.47, 1.33, -0.7] });
  },
  frog: () => undefined,
  antenna: (b, c) => b.add(box(0.34, 0.36, 0.14, 0.05), c.fur, { at: [0, 0.98, -0.46] }).add(box(0.16, 0.05, 0.04, 0.01), c.furAlt, { at: [0, 1.04, -0.54] }),
  horn: (b, c) => b.add(capsule(0.045, 0.3), c.fur, { at: [0.36, 0.86, -0.62], rot: [-0.5, 0, -0.6] }),
  crest: (b, c) => {
    for (const x of [-0.12, 0, 0.12]) b.add(ball(0.12, 10), c.fur, { at: [x, 0.88, -0.62], rot: [0.7, 0, -x * 3], scale: [0.5, 1.7, 0.35] });
  },
};

const addEyes = (head: GeoBuilder, gloss: GeoBuilder, c: CharacterDef): void => {
  const frog = c.ears === 'frog';
  const x = frog ? 0.22 : 0.165;
  const y = frog ? 0.38 : 0.06;
  const z = frog ? 0.23 : 0.355;
  const size = frog ? 0.92 : 1;
  gloss.addMirrored(() => ball(0.12 * size, 18), '#ffffff', { at: [x, y, z], scale: [0.86, 1.15, 0.55] });
  gloss.addMirrored(() => ball(0.09 * size, 16), new Color(c.paint).lerp(new Color(INK), 0.45), { at: [x - 0.012, y - 0.004, z + 0.035], scale: [0.85, 1.14, 0.48] });
  gloss.addMirrored(() => ball(0.066 * size, 14), INK, { at: [x - 0.014, y, z + 0.053], scale: [0.85, 1.15, 0.46] });
  gloss.addMirrored(() => ball(0.027, 8), '#ffffff', { at: [x + 0.014, y + 0.045, z + 0.082], scale: [1, 1, 0.5] });
  gloss.addMirrored(() => ball(0.013, 6), '#ffffff', { at: [x - 0.035, y - 0.04, z + 0.084], scale: [1, 1, 0.5] });
  if (frog) return;
  // 微微下壓的眉毛讓表情更有鬥志
  head.addMirrored(() => capsule(0.021, 0.1), new Color(c.fur).multiplyScalar(0.42), { at: [x, y + 0.155, z + 0.025], rot: [0, 0.35, Math.PI / 2 + 0.12] });
};

const addFace = (head: GeoBuilder, gloss: GeoBuilder, c: CharacterDef): void => {
  if (c.ears === 'antenna') {
    gloss.add(box(0.66, 0.36, 0.12, 0.08), INK, { at: [0, 0.05, 0.36] });
    head.addMirrored(() => capsule(0.05, 0.1), '#c9f7ff', { at: [0.15, 0.07, 0.425] });
    head.add(box(0.2, 0.03, 0.04, 0.01), '#c9f7ff', { at: [0, -0.06, 0.42] });
    return;
  }
  addEyes(head, gloss, c);
  if (c.ears === 'crest') return;
  const horn = c.ears === 'horn';
  const frog = c.ears === 'frog';
  head.add(ball(horn ? 0.27 : 0.18, 18), c.furAlt, { at: [0, -0.12, 0.34], scale: [1.15, 0.78, 0.85] });
  head.addMirrored(() => ball(0.07, 10), '#ff9aa2', { at: [0.29, -0.09, 0.27], scale: [0.9, 0.6, 0.35] });
  // 往上彎的嘴角
  head.add(torus(0.075, 0.012, Math.PI), INK, { at: [0, frog ? -0.12 : -0.13, horn ? 0.56 : 0.482], rot: [0.25, 0, Math.PI], scale: [frog ? 1.7 : 1, 0.75, 1] });
  if (frog || horn) return;
  gloss.add(ball(0.055, 12), INK, { at: [0, -0.05, 0.5], scale: [1.25, 0.85, 0.8] });
};

/** 推在額頭上的賽車護目鏡，讓角色有一致的車手識別。 */
const addGoggles = (head: GeoBuilder, gloss: GeoBuilder, c: CharacterDef): void => {
  if (c.ears === 'antenna' || c.ears === 'frog') return;
  head.add(torus(0.405, 0.026), c.paint, { at: [0, 0.17, -0.01], rot: [Math.PI / 2 - 0.3, 0, 0], scale: [1.03, 0.96, 1.7] });
  const tilt: [number, number, number] = [-0.5, 0.3, 0];
  head.addMirrored(() => torus(0.112, 0.028), INK, { at: [0.125, 0.285, 0.325], rot: tilt, scale: [1.12, 0.9, 1] });
  gloss.addMirrored(() => ball(0.108, 16), '#59c8e8', { at: [0.125, 0.285, 0.32], rot: tilt, scale: [1.1, 0.88, 0.42] });
};

const buildScarf = (color: string): BufferGeometry => {
  const builder = new GeoBuilder();
  for (const side of [1, -1]) {
    for (let i = 0; i < 4; i++) {
      builder.add(box(0.13 + i * 0.012, 0.03, 0.2, 0.012, 1), new Color(color).multiplyScalar(i === 3 ? 0.72 : 1), { at: [side * (0.06 + i * 0.03), -i * i * 0.012, -0.08 - i * 0.17], rot: [-i * 0.12, side * 0.12, side * 0.2] });
    }
  }
  return builder.build();
};

const buildBody = (c: CharacterDef): BufferGeometry => {
  const body = new GeoBuilder()
    .add(capsule(0.25, 0.26), c.paint, { at: [0, 0.82, -0.2] })
    .add(box(0.12, 0.34, 0.06, 0.02), c.paintAlt, { at: [0, 0.86, 0.04], rot: [-0.08, 0, 0] })
    .add(torus(0.17, 0.075), c.paintAlt, { at: [0, 1.09, -0.2], rot: [Math.PI / 2 - 0.12, 0, 0], scale: [1.08, 1, 1] })
    .addMirrored(() => ball(0.13, 12), c.paint, { at: [0.25, 0.99, -0.16] })
    .addMirrored(() => torus(0.105, 0.022), c.paintAlt, { at: [0.29, 0.95, -0.08], rot: [1.15 - Math.PI / 2, 0, -0.28] })
    // 手臂伸向方向盤
    .addMirrored(() => capsule(0.075, 0.32), c.paint, { at: [0.25, 0.9, 0.02], rot: [1.15, 0, -0.28] })
    .addMirrored(() => cylinder(0.092, 0.1, 0.09, 12), INK, { at: [0.2, 0.87, 0.18], rot: [1.15, 0, -0.28] })
    .addMirrored(() => ball(0.1, 12), '#ffffff', { at: [0.18, 0.85, 0.25] })
    .addMirrored(() => capsule(0.035, 0.05), '#ffffff', { at: [0.13, 0.89, 0.25], rot: [0, 0, 0.8] });
  TAILS[c.ears](body, c);
  return bakeOcclusion(body.build(), 0.45, 1.1, 0.45);
};

export const buildDriver = (c: CharacterDef): DriverGeometry => {
  const head = new GeoBuilder();
  const gloss = new GeoBuilder();
  if (c.ears === 'antenna') head.add(box(0.8, 0.66, 0.68, 0.16, 4), c.fur);
  else head.add(ball(0.42, 28), c.fur, { scale: [1.04, 0.94, 0.96] });
  addFace(head, gloss, c);
  EARS[c.ears](head, c);
  addGoggles(head, gloss, c);
  if (c.ears === 'frog') gloss.add(torus(0.4, 0.03), c.paint, { at: [0, 0.12, -0.02], rot: [Math.PI / 2 - 0.1, 0, 0], scale: [1.04, 0.97, 1.6] });
  return { body: buildBody(c), head: bakeOcclusion(head.build(), -0.42, 0.15, 0.6), headGloss: gloss.build(), scarf: buildScarf(c.paintAlt) };
};
