import { Group, Mesh, MeshBasicMaterial } from 'three';
import { createSunkenMaterial } from '../caustics';
import { box, GeoBuilder } from '../geometry';

const STONE = '#93a294';
const WORN = '#74887a';
/** 柱身要長到抬起時仍穿過拱頂，看起來才像由遺跡上方降下。 */
const HEIGHT = 13;
const COURSE = 2.1;

/** 由隧道拱頂降下的石柱；底部的符文在落下前發亮。 */
export const createStonePillar = (halfWidth: number, halfLength: number): { model: Group; glow: MeshBasicMaterial } => {
  const [width, length] = [halfWidth * 2, halfLength * 2];
  const stone = new GeoBuilder().add(box(width, 1.5, length, 0.22), STONE, { at: [0, 0.75, 0] });
  for (let y = 1.5, i = 0; y < HEIGHT; y += COURSE, i++) {
    stone.add(box(width - 0.7, COURSE - 0.08, length - 0.7, 0.14), i % 2 ? WORN : STONE, { at: [0, y + COURSE / 2, 0] });
  }
  const runes = new GeoBuilder();
  for (const side of [-1, 1]) {
    const z = side * (halfLength + 0.02);
    runes.add(box(width * 0.86, 0.14, 0.08, 0.02), '#ffffff', { at: [0, 1.2, z] }).add(box(width * 0.86, 0.14, 0.08, 0.02), '#ffffff', { at: [0, 0.32, z] });
    for (let i = -2; i <= 2; i++) runes.add(box(0.42, 0.42, 0.08, 0.02), '#ffffff', { at: [(i * width) / 6, 0.76, z], rot: [0, 0, Math.PI / 4] });
  }
  const glow = new MeshBasicMaterial({ color: '#4df0d8' });
  const body = new Mesh(stone.build(), createSunkenMaterial('rock'));
  body.castShadow = true;
  body.receiveShadow = true;
  const model = new Group();
  model.add(body, new Mesh(runes.build(), glow));
  return { model, glow };
};
