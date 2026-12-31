import { ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Shape } from 'three';
import type { CupId } from '../data/types';
import { cylinder, GeoBuilder, lathe, torus } from './geometry';

const METAL: Readonly<Record<CupId, { readonly body: string; readonly star: string }>> = {
  gold: { body: '#ffc22e', star: '#fff3b0' },
  silver: { body: '#c9d4e6', star: '#ffffff' },
  bronze: { body: '#d9884a', star: '#ffd9b0' },
};
const BASE_COLOR = '#2b2540';
const STAR_POINTS = 5;

const starGeometry = (radius: number, depth: number): ExtrudeGeometry => {
  const shape = new Shape();
  for (let i = 0; i < STAR_POINTS * 2; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.48;
    const angle = (i * Math.PI) / STAR_POINTS;
    const [x, y] = [Math.sin(angle) * r, Math.cos(angle) * r];
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: radius * 0.08, bevelThickness: depth * 0.4, bevelSegments: 2 });
};

/** 大獎賽獎盃，底部在原點，高約 1.9。 */
export const createTrophy = (cup: CupId): Group => {
  const { body, star } = METAL[cup];
  const geometry = new GeoBuilder()
    .add(cylinder(0.42, 0.5, 0.26, 24), BASE_COLOR, { at: [0, 0.13, 0] })
    .add(lathe([[0, 0.26], [0.34, 0.26], [0.3, 0.34], [0.12, 0.42], [0.1, 0.66], [0.2, 0.76], [0.5, 1.02], [0.63, 1.4], [0.66, 1.84], [0.72, 1.88], [0.66, 1.92], [0.6, 1.88], [0.54, 1.4], [0, 1.1]], 36), body)
    .addMirrored(() => torus(0.27, 0.06), body, { at: [0.74, 1.46, 0], scale: [0.85, 1.1, 1] })
    .add(starGeometry(0.3, 0.06), star, { at: [0, 1.46, 0.6], rot: [-0.12, 0, 0] })
    .build();
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.45, envMapIntensity: 1.5 }));
  mesh.castShadow = true;
  const root = new Group();
  root.add(mesh);
  return root;
};
