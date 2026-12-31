import { BufferAttribute, BufferGeometry, Color, DodecahedronGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { valueNoise } from '../../core/noise';
import { Rng } from '../../core/Rng';
import { bakeOcclusion, box, cone, cylinder, GeoBuilder, lathe } from '../geometry';
import { withGrain, type GrainKind } from '../surface';
import type { SceneryContext } from './scatter';

/** 不規則岩石；每個 seed 形狀不同。 */
export const rockGeometry = (seed: number, color: string, topColor?: string): BufferGeometry => {
  const source = new DodecahedronGeometry(1, 1);
  const position = source.getAttribute('position');
  const v = new Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const n = valueNoise(v.x * 1.7 + seed * 9.1, v.y * 1.7 + v.z * 1.3 + seed);
    v.multiplyScalar(0.72 + n * 0.55);
    v.y *= 0.75;
    position.setXYZ(i, v.x, v.y, v.z);
  }
  source.computeVertexNormals();
  const geometry = new GeoBuilder().add(source, color).build();
  if (topColor) paintTop(geometry, topColor);
  return bakeOcclusion(geometry, -0.5, 0.5, 0.55);
};

/** 朝上的面改塗另一種顏色（積雪、苔蘚）。 */
export const paintTop = (geometry: BufferGeometry, color: string): void => {
  const normal = geometry.getAttribute('normal');
  const colors = geometry.getAttribute('color') as BufferAttribute;
  const top = new Color(color);
  for (let i = 0; i < normal.count; i++) if (normal.getY(i) > 0.45) colors.setXYZ(i, top.r, top.g, top.b);
};

/** 草叢：數片彎曲的三角葉。 */
export const grassGeometry = (base: string, tip: string, blades: number, height: number, seed: number): BufferGeometry => {
  const rng = new Rng(seed);
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const from = new Color(base);
  const to = new Color(tip);
  for (let i = 0; i < blades; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const radius = rng.range(0, 0.5);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const lean = rng.range(0.1, 0.45);
    const h = height * rng.range(0.6, 1.1);
    const width = 0.06;
    const px = Math.cos(angle + 1.57) * width;
    const pz = Math.sin(angle + 1.57) * width;
    position.push(x - px, 0, z - pz, x + px, 0, z + pz, x + Math.cos(angle) * lean, h, z + Math.sin(angle) * lean);
    for (let k = 0; k < 3; k++) normal.push(0, 1, 0);
    color.push(from.r, from.g, from.b, from.r, from.g, from.b, to.r, to.g, to.b);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
  return geometry;
};

/** 熱氣球：在賽道上空緩慢漂浮，提供遠景的尺度感。 */
export const addBalloons = (ctx: SceneryContext, count: number, height: number): ((time: number) => void) => {
  const palette = [['#ff5a5f', '#fff3d6'], ['#3fc6d8', '#fff3d6'], ['#ffc93e', '#ff7a45'], ['#8a6bff', '#ffd1f0']];
  const balloons = Array.from({ length: count }, (_, i) => {
    const [a, b] = palette[i % palette.length];
    const envelope: [number, number][] = [[0.01, 0], [1.2, 0.2], [2.4, 2], [4.4, 4.6], [5.4, 7.6], [4.8, 10.4], [2.8, 12.4], [0.01, 13]];
    const mesh = new Mesh(
      new GeoBuilder().add(lathe(envelope, 16), a, { at: [0, 3, 0] }).add(lathe([[5.2, 6.6], [5.55, 7.6], [5.35, 8.8]], 16), b, { at: [0, 3, 0] })
        .add(cylinder(0.9, 0.7, 1.3, 10), '#8a5a35', { at: [0, 0.6, 0] }).build(),
      new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }),
    );
    const s = (i / count) * ctx.track.length;
    const p = new Vector3();
    ctx.track.main.pointAt(s, (i % 2 ? 1 : -1) * ctx.rng.range(55, 100), p);
    p.y += height + ctx.rng.range(0, 22);
    mesh.position.copy(p);
    mesh.scale.setScalar(ctx.rng.range(1, 1.7));
    ctx.group.add(mesh);
    return { mesh, y: p.y, phase: ctx.rng.range(0, 6) };
  });
  return (time) => balloons.forEach(({ mesh, y, phase }) => {
    mesh.position.y = y + Math.sin(time * 0.35 + phase) * 2.2;
    mesh.rotation.y = time * 0.05 + phase;
  });
};

/** 高架路段下方的支柱。 */
export const addBridgePillars = (ctx: SceneryContext, color: string, bottom: number, spacing: number): void => {
  const { track } = ctx;
  const builder = new GeoBuilder();
  for (const ribbon of track.ribbons) {
    for (let i = 0; i < ribbon.count; i += spacing) {
      if (!ribbon.bridge[i] || (ribbon === track.main && track.isGapAt(i * ribbon.step))) continue;
      if (ctx.roll?.contains(ribbon, i * ribbon.step)) continue;
      const top = ribbon.py[i] - 1.5;
      const ground = ctx.terrain ? Math.min(ctx.terrain.heightAt(ribbon.px[i], ribbon.pz[i]) - 2, top - 1) : bottom;
      // 支柱不能立在下方的路面上
      const blocked = ctx.terrain !== null && ctx.field.query(ribbon.px[i], ribbon.pz[i], false, { edge: 0, height: 0 }).edge < 2;
      if (blocked) continue;
      const h = top - ground;
      builder.add(cylinder(1.1, 1.5, h, 12), color, { at: [ribbon.px[i], ground + h / 2, ribbon.pz[i]] });
      builder.add(cylinder(3.6, 1.2, 1.4, 12), color, { at: [ribbon.px[i], top - 0.6, ribbon.pz[i]] });
    }
  }
  if (builder.isEmpty) return;
  const mesh = new Mesh(builder.build(), withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 'concrete'));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  ctx.group.add(mesh);
};

/** 橋墩立在下層護欄外的距離。 */
const PORTAL_MARGIN = 1.8;
/** 橋面厚度加上橫樑半高。 */
const PORTAL_DROP = 1.9;

/** 架在主線正上方的高架：兩側立柱加橫樑，撐住橋面又不擋下層。 */
export const addDeckPortals = (ctx: SceneryContext, color: string, spacing: number): void => {
  const { track, terrain } = ctx;
  const { main } = track;
  if (!terrain) return;
  const builder = new GeoBuilder();
  const below = { index: 0, u: 0, s: 0, lateral: 0, distSq: 0 };
  const p = { x: 0, y: 0, z: 0 };
  for (const { ribbon } of track.branches) {
    for (let i = 0; i < ribbon.count; i += spacing) {
      if (!ribbon.bridge[i]) continue;
      main.project(ribbon.px[i], ribbon.pz[i], 0, Infinity, below);
      const reach = main.hw[below.index] + main.shoulder + PORTAL_MARGIN;
      if (Math.abs(below.lateral) + ribbon.hw[i] + ribbon.shoulder > reach) continue;
      const beam = ribbon.py[i] - PORTAL_DROP;
      const posts = [-reach, reach].map((lateral) => {
        main.pointAt(below.s, lateral, p);
        return { x: p.x, z: p.z, ground: terrain.heightAt(p.x, p.z) - 2 };
      });
      if (posts.some(({ x, z }) => ctx.field.query(x, z, false, { edge: 0, height: 0 }).edge < 1)) continue;
      for (const { x, z, ground } of posts) builder.add(cylinder(0.9, 1.25, beam - ground, 12), color, { at: [x, (beam + ground) / 2, z] });
      main.pointAt(below.s, 0, p);
      builder.add(box(reach * 2 + 2.6, 1.2, 1.7, 0.18), color, { at: [p.x, beam, p.z], rot: [0, main.yawAt(below.s), 0] });
    }
  }
  if (!builder.isEmpty) addTo(ctx, builder.build(), 'concrete', 0.8);
};

export const pineGeometry = (leaf: string, snow: string | null): BufferGeometry => {
  const builder = new GeoBuilder().add(cylinder(0.16, 0.26, 1.4, 7), '#6b4a35', { at: [0, 0.6, 0] });
  const tiers: [number, number, number][] = [[1.75, 2.2, 1.9], [1.4, 1.9, 3.1], [1.0, 1.7, 4.2], [0.6, 1.3, 5.2]];
  tiers.forEach(([r, h, y], i) => {
    builder.add(cone(r, h, 9), leaf, { at: [0, y, 0], rot: [0, i * 0.7, 0] });
    if (snow) builder.add(cone(r * 0.74, h * 0.62, 9), snow, { at: [0, y + h * 0.23, 0], rot: [0, i * 0.7, 0] });
  });
  return bakeOcclusion(builder.build(), 0, 5.5, 0.55);
};

export const addTo = (ctx: SceneryContext, geometry: BufferGeometry, grain: GrainKind, roughness = 0.7): Mesh => {
  const mesh = new Mesh(geometry, withGrain(new MeshStandardMaterial({ vertexColors: true, roughness }), grain));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  ctx.group.add(mesh);
  return mesh;
};
