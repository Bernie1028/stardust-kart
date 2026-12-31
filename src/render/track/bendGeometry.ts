import { BufferAttribute, BufferGeometry, Matrix4, Mesh, Vector3, type Object3D } from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { RoadRoll } from './RoadRoll';

/** 三角形的最大邊長；太大時平面三角形會偏離扭曲的路面，車輪看起來會陷入或懸空。 */
const MAX_EDGE = 1.6;
const MAX_SPLITS = 24;

const pick = (source: BufferGeometry, triangles: readonly number[]): BufferGeometry => {
  const geometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const size = attribute.itemSize;
    const array = new Float32Array(triangles.length * 3 * size);
    triangles.forEach((t, i) => array.set(attribute.array.subarray(t * 3 * size, (t + 1) * 3 * size) as Float32Array, i * 3 * size));
    geometry.setAttribute(name, new BufferAttribute(array, size));
  }
  return geometry;
};

/** 把模型中位於翻滾路段的三角形切細並彎成翻滾後的形狀，其餘保持原樣。 */
export const bendGeometry = (source: BufferGeometry, roll: RoadRoll): BufferGeometry => {
  const flat = source.index ? source.toNonIndexed() : source;
  const position = flat.getAttribute('position');
  const frame = new Matrix4();
  const inside = (i: number): boolean => roll.frameAt(position.getX(i), position.getY(i), position.getZ(i), frame);
  const [bent, rest]: [number[], number[]] = [[], []];
  for (let t = 0; t < position.count / 3; t++) (inside(t * 3) || inside(t * 3 + 1) || inside(t * 3 + 2) ? bent : rest).push(t);
  if (bent.length === 0) return source;

  const fine = new TessellateModifier(MAX_EDGE, MAX_SPLITS).modify(pick(flat, bent));
  // 細分工具只保留標準屬性；其餘補零（翻滾路段沒有岔路接合）
  for (const [name, { itemSize }] of Object.entries(flat.attributes)) {
    if (!fine.hasAttribute(name)) fine.setAttribute(name, new BufferAttribute(new Float32Array(fine.getAttribute('position').count * itemSize), itemSize));
  }
  const [points, normals] = [fine.getAttribute('position'), fine.getAttribute('normal')];
  const v = new Vector3();
  for (let i = 0; i < points.count; i++) {
    v.fromBufferAttribute(points, i);
    if (!roll.frameAt(v.x, v.y, v.z, frame)) continue;
    v.applyMatrix4(frame);
    points.setXYZ(i, v.x, v.y, v.z);
    v.fromBufferAttribute(normals, i).transformDirection(frame);
    normals.setXYZ(i, v.x, v.y, v.z);
  }
  const result = rest.length > 0 ? mergeGeometries([pick(flat, rest), fine]) : fine;
  result.computeBoundingSphere();
  return result;
};

/** 彎曲群組內所有以世界座標建立的模型。 */
export const bendMeshes = (root: Object3D, roll: RoadRoll): void =>
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const source = object.geometry as BufferGeometry;
    const next = bendGeometry(source, roll);
    if (next === source) return;
    object.geometry = next;
    source.dispose();
  });
