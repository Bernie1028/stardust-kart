import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3, type Material } from 'three';
import type { ThemeDef, ThemeId } from '../../data/types';
import { bakeOcclusion, ball, box, cone, cylinder, GeoBuilder, torus } from '../geometry';
import { createSunkenMaterial } from '../caustics';
import type { SceneryContext } from './scatter';
import { createWindMaterial } from './wind';

/** 局部 +z 朝向賽道。 */
interface TracksideModel {
  readonly solid: BufferGeometry;
  readonly glow?: BufferGeometry;
  readonly material: Material;
  /** 每隔幾公尺一座。 */
  readonly spacing: number;
}

const OFFSET = 1.35;
const LAMP_GLOW = 2.6;

/** 羽毛旗的弧形旗面，雙面。 */
const featherFlag = (color: string, accent: string): BufferGeometry => {
  const rows = 9;
  const position: number[] = [];
  const colors: number[] = [];
  const main = new Color(color);
  const stripe = new Color(accent);
  const edge = (t: number): number => 0.35 + 0.85 * Math.sin(Math.min(1, t * 1.05) * Math.PI) ** 0.6;
  for (let i = 0; i < rows; i++) {
    const [t0, t1] = [i / rows, (i + 1) / rows];
    const [y0, y1] = [1.1 + t0 * 3.6, 1.1 + t1 * 3.6];
    const quad = [[0.05, y0], [edge(t0), y0], [edge(t1), y1], [0.05, y0], [edge(t1), y1], [0.05, y1]];
    const c = i === 2 || i === 3 || i === 6 ? stripe : main;
    for (const list of [quad, [...quad].reverse()]) for (const [x, y] of list) {
      position.push(x, y, 0);
      colors.push(c.r, c.g, c.b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  return geometry;
};

const flagModel = (theme: ThemeDef): TracksideModel => {
  const pole = new GeoBuilder().add(cylinder(0.035, 0.05, 4.9, 8), '#e9ecf4', { at: [0, 2.45, 0] }).add(cylinder(0.3, 0.36, 0.16, 12), '#3a3f52', { at: [0, 0.05, 0] }).build();
  const cloth = featherFlag(theme.wallAccent, '#ffffff');
  return { solid: mergeColored(pole, cloth), material: createWindMaterial(0.011, { roughness: 0.6 }), spacing: 34 };
};

const lanternModel = (): TracksideModel => ({
  solid: bakeOcclusion(new GeoBuilder()
    .add(cylinder(0.11, 0.15, 3.4, 8), '#6a4a36', { at: [0, 1.7, 0] }).add(box(0.12, 0.12, 1.1, 0.03), '#6a4a36', { at: [0, 3.2, 0.42] })
    .add(cone(0.36, 0.3, 6), '#2f3850', { at: [0, 3.02, 0.85] }).add(cone(0.4, 0.14, 6), '#ffffff', { at: [0, 3.2, 0.85] })
    .add(cylinder(0.24, 0.24, 0.06, 6), '#2f3850', { at: [0, 2.42, 0.85] }).add(ball(0.22, 8), '#ffffff', { at: [0, 3.42, 0], scale: [1, 0.6, 1] }).build(), 0, 2.5, 0.6),
  glow: new GeoBuilder().add(cylinder(0.2, 0.17, 0.42, 6), '#ffb45a', { at: [0, 2.67, 0.85] }).build(),
  material: new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), spacing: 26,
});

const neonLampModel = (theme: ThemeDef): TracksideModel => ({
  solid: new GeoBuilder().add(cylinder(0.09, 0.16, 6.2, 8), '#3a3566', { at: [0, 2.6, 0] }).add(box(0.16, 0.12, 2.3, 0.04), '#3a3566', { at: [0, 5.75, 1], rot: [-0.12, 0, 0] }).build(),
  glow: new GeoBuilder().add(box(0.24, 0.07, 1.4, 0.03), '#e9f6ff', { at: [0, 5.76, 1.4], rot: [-0.12, 0, 0] }).add(box(0.05, 4.4, 0.05, 0.02), theme.wallAccent, { at: [0, 2.7, 0.15] }).build(),
  material: new MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.6 }), spacing: 30,
});

const flowerPostModel = (): TracksideModel => ({
  solid: new GeoBuilder().add(cylinder(0.08, 0.11, 3.4, 8), '#8a5f3e', { at: [0, 1.6, 0] }).add(box(0.09, 0.09, 1.2, 0.03), '#8a5f3e', { at: [0, 3.1, 0.3] })
    .add(cone(0.36, 0.42, 9), '#a9764a', { at: [0, 2.42, 0.75], rot: [Math.PI, 0, 0] }).add(cylinder(0.02, 0.02, 0.5, 4), '#6b4a3c', { at: [0, 2.85, 0.75] })
    .add(ball(0.26, 8), '#6fae54', { at: [0, 2.66, 0.75], scale: [1.4, 0.7, 1.4] }).add(ball(0.17, 7), '#ff86ad', { at: [0.2, 2.8, 0.82] }).add(ball(0.16, 7), '#fff4f2', { at: [-0.18, 2.82, 0.65] })
    .add(ball(0.15, 7), '#ffd35c', { at: [0.02, 2.84, 0.98] }).add(ball(0.16, 7), '#ff6f7d', { at: [0.03, 2.8, 0.5] }).build(),
  material: new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), spacing: 32,
});

const seaLampModel = (theme: ThemeDef): TracksideModel => ({
  solid: bakeOcclusion(new GeoBuilder().add(box(0.95, 0.35, 0.95, 0.08), '#8c9a8c', { at: [0, 0.1, 0] }).add(cylinder(0.26, 0.38, 1.7, 8), '#a9b3a2', { at: [0, 1.05, 0] })
    .add(cylinder(0.5, 0.28, 0.3, 8), '#8c9a8c', { at: [0, 2, 0] }).build(), 0, 1.6, 0.5),
  glow: new GeoBuilder().add(ball(0.33, 14), theme.wallAccent, { at: [0, 2.42, 0] }).build(),
  material: createSunkenMaterial('rock'), spacing: 24,
});

const gasLampModel = (): TracksideModel => ({
  solid: new GeoBuilder().add(cylinder(0.09, 0.14, 4.2, 10), '#7a5230', { at: [0, 1.9, 0] }).add(torus(0.2, 0.05), '#d9973c', { at: [0, 0.7, 0], rot: [Math.PI / 2, 0, 0] })
    .add(torus(0.45, 0.05, Math.PI), '#d9973c', { at: [0, 3.95, 0.45], rot: [0, Math.PI / 2, 0] }).add(cone(0.4, 0.34, 8), '#d9973c', { at: [0, 3.95, 0.9] }).add(cylinder(0.27, 0.2, 0.09, 8), '#d9973c', { at: [0, 3.2, 0.9] }).build(),
  glow: new GeoBuilder().add(cylinder(0.24, 0.18, 0.52, 8), '#ffb450', { at: [0, 3.5, 0.9] }).build(),
  material: new MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.75 }), spacing: 26,
});

const mastModel = (theme: ThemeDef): TracksideModel => ({
  solid: new GeoBuilder().add(box(0.34, 5.6, 0.22, 0.08), '#e9edf3', { at: [0, 2.4, 0] }).add(box(0.42, 0.7, 0.32, 0.08), '#ff7a2a', { at: [0, 0.7, 0] })
    .add(box(0.5, 0.2, 1.7, 0.08), '#e9edf3', { at: [0, 5.2, 0.7], rot: [-0.1, 0, 0] }).build(),
  glow: new GeoBuilder().add(box(0.34, 0.05, 1.3, 0.02), '#f2f7ff', { at: [0, 5.07, 0.78], rot: [-0.1, 0, 0] }).add(box(0.07, 3.4, 0.05, 0.02), theme.wallAccent, { at: [0, 2.9, 0.13] }).build(),
  material: new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2 }), spacing: 30,
});

const mergeColored = (...parts: BufferGeometry[]): BufferGeometry => {
  const geometry = new BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const arrays = parts.map((p) => p.getAttribute(name).array as Float32Array);
    const merged = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
    arrays.reduce((at, a) => (merged.set(a, at), at + a.length), 0);
    geometry.setAttribute(name, new BufferAttribute(merged, 3));
  }
  parts.forEach((p) => p.dispose());
  return geometry;
};

const modelFor = (theme: ThemeDef): TracksideModel => {
  const models: Readonly<Record<ThemeId, (theme: ThemeDef) => TracksideModel>> = {
    coral: flagModel, canyon: flagModel, aurora: lanternModel, neon: neonLampModel,
    meadow: flowerPostModel, abyss: seaLampModel, clockwork: gasLampModel, orbit: mastModel,
  };
  return models[theme.id](theme);
};

/** 沿賽道外緣等距立起旗幟或路燈，加強速度感並標示路線。 */
export const addTrackside = (ctx: SceneryContext): void => {
  const { track, theme, terrain } = ctx;
  const { main } = track;
  const { solid, glow, material, spacing } = modelFor(theme);
  const matrices: Matrix4[] = [];
  const frame = new Matrix4();
  const p = new Vector3();
  const up = new Vector3(0, 1, 0);
  for (let n = 0, s = spacing; s < track.length - spacing; s += spacing, n++) {
    const i = main.indexAt(s);
    const side = n % 2 ? 1 : -1;
    const onBridge = main.bridge[i] === 1;
    if (track.isGapAt(s) || (onBridge && terrain)) continue;
    if ((side < 0 ? main.leftOpen : main.rightOpen)[i]) continue;
    main.pointAt(s, side * (main.hw[i] + main.shoulder + (terrain ? OFFSET : 0.25)), p);
    if (track.isInsideOther(main, p.x, p.y, p.z, 2)) continue;
    const y = terrain ? Math.min(p.y, terrain.heightAt(p.x, p.z)) - 0.1 : p.y;
    const facing = new Quaternion().setFromAxisAngle(up, main.yawAt(s) + (side * Math.PI) / 2);
    const matrix = new Matrix4().compose(new Vector3(p.x, y, p.z), facing, new Vector3(1, 1, 1));
    if (ctx.roll?.frameAt(p.x, y, p.z, frame)) matrix.premultiply(frame);
    matrices.push(matrix);
  }
  const place = (geometry: BufferGeometry, surface: Material, shadow: boolean): void => {
    const mesh = new InstancedMesh(geometry, surface, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    mesh.computeBoundingSphere();
    ctx.group.add(mesh);
  };
  place(solid, material, true);
  if (glow) place(glow, new MeshBasicMaterial({ vertexColors: true, color: new Color(LAMP_GLOW, LAMP_GLOW, LAMP_GLOW) }), false);
};
