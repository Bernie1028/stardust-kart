import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3, type Material } from 'three';
import type { ThemeDef } from '../../data/types';
import { bakeOcclusion, ball, box, cone, cylinder, GeoBuilder } from '../geometry';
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
  if (theme.id === 'neon') return neonLampModel(theme);
  return theme.id === 'aurora' ? lanternModel() : flagModel(theme);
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
