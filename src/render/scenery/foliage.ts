import { BufferAttribute, BufferGeometry, Color } from 'three';
import { Rng } from '../../core/Rng';
import { bakeOcclusion, ball, cylinder, GeoBuilder } from '../geometry';

const FROND_SEGMENTS = 8;

/** 帶鋸齒與中脈摺線的羽狀葉，沿 +x 伸展並自然下垂；材質需為雙面。 */
const frondGeometry = (length: number, width: number, droop: number): BufferGeometry => {
  const position: number[] = [];
  const spine = (t: number): [number, number] => [Math.sin(t * droop) / droop * length, 0.42 * Math.sin(t * Math.PI * 0.7) - (1 - Math.cos(t * droop)) / droop * length * 0.9];
  const widthAt = (t: number): number => width * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) ** 0.7;
  for (let i = 0; i < FROND_SEGMENTS; i++) {
    const t0 = i / FROND_SEGMENTS;
    const t1 = (i + 1) / FROND_SEGMENTS;
    const [x0, y0] = spine(t0);
    const [x1, y1] = spine(t1);
    // 每段外緣往葉尖方向斜拉，形成分裂的葉片輪廓
    const w = widthAt((t0 + t1) / 2);
    const tipX = x1 + (length / FROND_SEGMENTS) * 0.55;
    const tipY = y1 - w * 0.42;
    for (const side of [1, -1]) {
      const a = [x0, y0, 0];
      const b = [x1, y1, 0];
      const c = [tipX, tipY, side * w];
      const d = [x0 + (x1 - x0) * 0.3, y0 - w * 0.3, side * w * 0.72];
      const quads = [a, b, c, a, c, d];
      const flipped = [a, c, b, a, d, c];
      for (const v of side > 0 ? flipped : quads) position.push(...v);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.computeVertexNormals();
  return geometry;
};

export const palmGeometry = (lean: number): BufferGeometry => {
  const builder = new GeoBuilder();
  const segments = 9;
  let x = 0;
  for (let i = 0; i < segments; i++) {
    const t = i / segments;
    x += lean * t * 0.35;
    builder.add(cylinder(0.24 - t * 0.09, 0.2 - t * 0.07, 0.86, 7), i % 2 ? '#a9825a' : '#8f6a45', { at: [x, 0.4 + i * 0.79, 0], rot: [0, i * 0.5, -lean * t * 0.32] });
  }
  const top = segments * 0.79 + 0.1;
  const rng = new Rng(Math.round(lean * 100));
  for (const [count, length, droop, lift, color] of [[7, 3.3, 1.5, 0, '#3c8f3a'], [6, 3.0, 1.0, 0.16, '#57b348'], [4, 2.1, 0.55, 0.28, '#8fd45e']] as const) {
    for (let f = 0; f < count; f++) {
      const angle = ((f + lift * 2.5) / count) * Math.PI * 2 + rng.range(-0.15, 0.15);
      builder.add(frondGeometry(length * rng.range(0.9, 1.1), 0.5, droop), new Color(color).multiplyScalar(rng.range(0.85, 1.12)), { at: [x, top + lift, 0], rot: [0, angle, lift * 1.4] });
    }
  }
  for (let c = 0; c < 4; c++) builder.add(ball(0.17, 6), c % 2 ? '#7a4d28' : '#8f9a3a', { at: [x + Math.cos(c * 1.6) * 0.24, top - 0.14, Math.sin(c * 1.6) * 0.24] });
  return builder.build();
};

/** 由多個葉團組成的灌木，底部偏暗。 */
export const bushGeometry = (colors: readonly string[], seed: number): BufferGeometry => {
  const rng = new Rng(seed);
  const builder = new GeoBuilder();
  for (let i = 0; i < 6; i++) {
    const angle = i * 2.4;
    const distance = i === 0 ? 0 : rng.range(0.45, 0.85);
    const r = i === 0 ? 0.8 : rng.range(0.36, 0.6);
    builder.add(ball(r, 7), colors[i % colors.length], { at: [Math.cos(angle) * distance, r * 0.6 + (i === 0 ? 0.15 : 0), Math.sin(angle) * distance], scale: [1, 0.86, 1] });
  }
  return bakeOcclusion(builder.build(), 0, 1.1, 0.42);
};
