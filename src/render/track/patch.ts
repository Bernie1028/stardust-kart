import { BufferAttribute, BufferGeometry } from 'three';
import type { Ribbon } from '../../sim/track/Ribbon';

export const RAMP_SEGMENTS = 10;

/** 貼合路面的長方形貼片，heightAt 為額外高度（t 為 0 到 1 的前後比例）。 */
export const patchGeometry = (
  ribbon: Ribbon, s: number, length: number, lateral: number, halfWidth: number, heightAt: (t: number) => number, segments = RAMP_SEGMENTS,
): BufferGeometry => {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const p = { x: 0, y: 0, z: 0 };
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    for (const side of [-1, 1]) {
      ribbon.pointAt(s + length * t, lateral + side * halfWidth, p);
      position.push(p.x, p.y + heightAt(t), p.z);
      uv.push(side < 0 ? 0 : 1, t);
    }
    if (i > 0) {
      const a = (i - 1) * 2;
      index.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
};
