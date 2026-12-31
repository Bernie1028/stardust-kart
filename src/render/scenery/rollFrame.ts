import { Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three';
import { glowing, NEON } from '../glow';
import { cylinder, GeoBuilder } from '../geometry';
import { withGrain } from '../surface';
import type { SceneryContext } from './scatter';

const SPACING = 26;
/** 光環半徑：須大於翻滾路面最外側的角落。 */
const RADIUS = 14.5;
const HUES = ['#33e6ff', '#5cb4ff', '#7c88ff', '#9b5bff', '#d14cff', '#ff3fb4'];

/** 翻滾路段的外框：等距光環，遠遠就能看出路面在環內翻轉。ground 為立柱底部高度，null 代表懸浮。 */
export const addRollFrame = (ctx: SceneryContext, ground: number | null, hues: readonly string[] = HUES): void => {
  const { roll, track: { main } } = ctx;
  if (!roll) return;
  const posts = new GeoBuilder();
  const count = Math.floor((roll.to - roll.from) / SPACING);
  const center = new Vector3();
  for (let i = 0; i <= count; i++) {
    const s = roll.from + ((roll.to - roll.from) * i) / count;
    roll.axisAt(s, center);
    const ring = new Mesh(new TorusGeometry(RADIUS, 0.2, 8, 64), new MeshBasicMaterial({ color: glowing(hues[i % hues.length], NEON.ring) }));
    ring.applyMatrix4(new Matrix4().makeRotationY(main.yawAt(s)).setPosition(center));
    ctx.group.add(ring);
    if (ground === null) continue;
    const top = center.y - RADIUS;
    posts.add(cylinder(0.8, 1.3, top - ground, 12), '#2f2a55', { at: [center.x, (top + ground) / 2, center.z] });
  }
  if (posts.isEmpty) return;
  const mesh = new Mesh(posts.build(), withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 'concrete'));
  ctx.group.add(mesh);
};
