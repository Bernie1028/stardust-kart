import { BufferAttribute, BufferGeometry, Color } from 'three';
import { Rng } from '../../core/Rng';
import { bakeOcclusion, ball, box, cone, cylinder, GeoBuilder, lathe } from '../geometry';

/** 風車塔身：石砌基座、白牆、環形走廊與可轉動的木瓦頂。風葉另外建立以便旋轉。 */
export const windmillTower = (roof: string): BufferGeometry => {
  const builder = new GeoBuilder()
    .add(cylinder(4.5, 5, 3.4, 12), '#b9a48c', { at: [0, 1.2, 0] })
    .add(cylinder(2.75, 4.3, 15, 12), '#fbf4e8', { at: [0, 10.2, 0] })
    .add(cylinder(5.9, 5.7, 0.35, 12), '#8a5f3e', { at: [0, 6, 0] })
    .add(cylinder(2.95, 2.95, 0.5, 12), '#8a5f3e', { at: [0, 17.6, 0] })
    .add(lathe([[3.15, 0], [3.2, 0.5], [2.5, 2.2], [1.3, 3.6], [0.01, 4.1]], 16), roof, { at: [0, 17.7, 0] })
    .add(cylinder(0.34, 0.4, 3.4, 10), '#5e3f29', { at: [0, 18.9, 2.7], rot: [Math.PI / 2, 0, 0] })
    .add(box(1.5, 2.7, 0.3, 0.1), '#7a4f33', { at: [0, 1.6, 4.62], rot: [-0.12, 0, 0] });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    builder.add(box(0.12, 1.1, 0.12, 0.02), '#8a5f3e', { at: [Math.cos(a) * 5.5, 6.7, Math.sin(a) * 5.5] });
    builder.add(box(2.95, 0.1, 0.1, 0.02), '#8a5f3e', { at: [Math.cos(a + 0.26) * 5.35, 7.2, Math.sin(a + 0.26) * 5.35], rot: [0, -a - 0.26 + Math.PI / 2, 0] });
  }
  for (const [y, r] of [[9.8, 3.75], [13.2, 3.25]] as const) for (const a of [0.5, 2.1, 3.7, 5.3]) {
    builder.add(box(0.95, 1.4, 0.2, 0.05), '#4d6b8a', { at: [Math.sin(a) * r, y, Math.cos(a) * r], rot: [-0.1, a, 0] });
    builder.add(box(1.25, 0.18, 0.4, 0.04), '#8a5f3e', { at: [Math.sin(a) * (r + 0.06), y - 0.8, Math.cos(a) * (r + 0.06)], rot: [0, a, 0] });
  }
  return bakeOcclusion(builder.build(), 0, 9, 0.68);
};

/** 四片格柵風葉，半邊掛帆布；局部原點為轉軸。 */
export const windmillSails = (cloth: string): BufferGeometry => {
  const builder = new GeoBuilder().add(cylinder(0.75, 0.75, 0.9, 12), '#5e3f29', { rot: [Math.PI / 2, 0, 0] });
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const place = (x: number, y: number, z = 0): [number, number, number] => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
    builder.add(box(0.36, 13, 0.3, 0.05), '#6b4730', { at: place(0, 6.5), rot: [0, 0, a] });
    builder.add(box(0.12, 10, 0.12, 0.02), '#7a5236', { at: place(2.1, 7.6), rot: [0, 0, a] });
    for (let r = 0; r < 9; r++) builder.add(box(2.1, 0.1, 0.1, 0.02), '#7a5236', { at: place(1.05, 2.8 + r * 1.2), rot: [0, 0, a] });
    builder.add(box(1.75, 9.2, 0.05, 0.02), cloth, { at: place(1.05, 7.6, -0.08), rot: [0, 0.1, a] });
  }
  return builder.build();
};

/** 開花的樹：由許多小花團組成，底部偏深、頂部受光偏白。 */
export const blossomTree = (seed: number, dark: string, light: string): BufferGeometry => {
  const rng = new Rng(seed);
  const builder = new GeoBuilder().add(cylinder(0.2, 0.38, 2.6, 8), '#6b4a3c', { at: [0, 1.2, 0] });
  for (const [a, lean] of [[0.4, 0.55], [2.6, 0.6], [4.6, 0.5]] as const) {
    builder.add(cylinder(0.09, 0.17, 2, 6), '#6b4a3c', { at: [Math.cos(a) * 0.55, 3, Math.sin(a) * 0.55], rot: [Math.sin(a) * lean, 0, -Math.cos(a) * lean] });
  }
  const [low, high] = [new Color(dark), new Color(light)];
  for (let i = 0; i < 78; i++) {
    const a = i * 2.4;
    const t = i / 78;
    const reach = Math.sin(Math.min(1, t * 1.05 + 0.12) * Math.PI) ** 0.7 * rng.range(1.5, 2.5);
    const y = 3.1 + t * 2.7 + rng.range(-0.2, 0.2);
    const r = rng.range(0.26, 0.62);
    builder.add(ball(r, 5), low.clone().lerp(high, t * 0.75 + rng.range(0, 0.3)), { at: [Math.cos(a) * reach, y, Math.sin(a) * reach], scale: [1, 0.78, 1], rot: [0, a, 0.2] });
  }
  return bakeOcclusion(builder.build(), 2.2, 6, 0.62);
};

/** 一叢鬱金香；花朵為白色，由實例顏色染上所屬花帶的顏色，莖葉以深色保持偏綠。 */
export const tulipClump = (seed: number): BufferGeometry => {
  const rng = new Rng(seed);
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const triangle = (points: readonly (readonly number[])[], tones: readonly (readonly number[])[]): void => {
    points.forEach((p, i) => {
      position.push(...p);
      normal.push(0, 1, 0);
      color.push(...tones[i]);
    });
  };
  const [stem, leaf] = [[0.12, 0.26, 0.09], [0.2, 0.42, 0.13]];
  for (let n = 0; n < 7; n++) {
    const a = rng.range(0, 6.28);
    const d = rng.range(0.05, 0.62);
    const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
    const h = rng.range(0.42, 0.66);
    const turn = rng.range(0, 3);
    const [cx, cz] = [Math.cos(turn), Math.sin(turn)];
    triangle([[x - cx * 0.02, 0, z - cz * 0.02], [x + cx * 0.02, 0, z + cz * 0.02], [x, h, z]], [stem, stem, stem]);
    triangle([[x, 0, z], [x + cx * 0.06, 0.04, z + cz * 0.06], [x + cx * 0.2, h * 0.72, z + cz * 0.2]], [stem, leaf, leaf]);
    // 三片花瓣圍成杯狀
    for (let k = 0; k < 3; k++) {
      const b = turn + (k * Math.PI * 2) / 3;
      const [ux, uz, vx, vz] = [Math.cos(b), Math.sin(b), Math.cos(b + 1.15), Math.sin(b + 1.15)];
      const shade = 0.72 + k * 0.09;
      const base = [shade, shade, shade];
      triangle([[x, h - 0.02, z], [x + ux * 0.105, h + 0.1, z + uz * 0.105], [x + vx * 0.105, h + 0.1, z + vz * 0.105]], [base, [0.94, 0.94, 0.94], [0.94, 0.94, 0.94]]);
      triangle([[x + ux * 0.105, h + 0.1, z + uz * 0.105], [x + vx * 0.105, h + 0.1, z + vz * 0.105], [x + (ux + vx) * 0.055, h + 0.25, z + (uz + vz) * 0.055]], [[0.94, 0.94, 0.94], [0.94, 0.94, 0.94], [1, 1, 1]]);
    }
  }
  const geometry = new BufferGeometry();
  for (const [name, list] of [['position', position], ['normal', normal], ['color', color]] as const) geometry.setAttribute(name, new BufferAttribute(new Float32Array(list), 3));
  return geometry;
};

export const cottage = (wall: string, roof: string): BufferGeometry => {
  const builder = new GeoBuilder().add(box(7, 3.6, 5, 0.1), wall, { at: [0, 1.7, 0] });
  for (const side of [-1, 1]) builder.add(box(7.8, 0.35, 3.9, 0.08), roof, { at: [0, 4.5, side * 1.45], rot: [side * 0.72, 0, 0] });
  for (const x of [-3.42, 3.42]) builder.add(cone(3.3, 2.5, 4), wall, { at: [x, 4.5, 0], rot: [0, Math.PI / 4, 0], scale: [0.05, 1, 1] });
  builder.add(box(0.8, 2.2, 0.8, 0.05), '#b5785c', { at: [2, 6, 0.4] }).add(box(1.1, 2.1, 0.12, 0.05), '#7a4f33', { at: [0, 1.05, 2.52] });
  for (const x of [-2.2, 2.2]) builder.add(box(1.2, 1.1, 0.12, 0.04), '#5a7896', { at: [x, 1.9, 2.52] }).add(box(1.5, 0.35, 0.4, 0.06), '#ff86ad', { at: [x, 1.15, 2.65] });
  return bakeOcclusion(builder.build(), 0, 4, 0.7);
};

export const hayBale = (): BufferGeometry =>
  new GeoBuilder().add(cylinder(0.85, 0.85, 1.3, 16), '#e0bb62', { at: [0, 0.8, 0], rot: [0, 0, Math.PI / 2] })
    .add(cylinder(0.6, 0.6, 1.34, 12), '#c99c46', { at: [0, 0.8, 0], rot: [0, 0, Math.PI / 2] }).build();
