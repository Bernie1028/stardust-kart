import { BufferAttribute, BufferGeometry, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { ALL_TRACKS as TRACKS } from '../src/data/tracks';
import { NEON_SKYWAY } from '../src/data/tracks/neonSkyway';
import { bendGeometry } from '../src/render/track/bendGeometry';
import { RoadRoll } from '../src/render/track/RoadRoll';
import { Track } from '../src/sim/track/Track';

const track = new Track(NEON_SKYWAY);
const { main } = track;
const roll = RoadRoll.of(track)!;
const middle = (roll.from + roll.to) / 2;

const flatPoint = (s: number, lateral = 0, height = 0): Vector3 => {
  const p = new Vector3();
  main.pointAt(s, lateral, p);
  p.y += height;
  return p;
};
const frame = (p: Vector3): Matrix4 => {
  const m = new Matrix4();
  roll.frameAt(p.x, p.y, p.z, m);
  return m;
};
const bent = (p: Vector3): Vector3 => p.clone().applyMatrix4(frame(p));
const upAt = (s: number): Vector3 => new Vector3(0, 1, 0).transformDirection(frame(flatPoint(s)));

describe('翻滾路段的換算', () => {
  test('進出口與路段外完全不變，中間上下顛倒', () => {
    for (const s of [roll.from - 5, roll.from, roll.to, roll.to + 5]) expect(bent(flatPoint(s, 4, 1)).distanceTo(flatPoint(s, 4, 1))).toBeLessThan(0.01);
    expect(upAt(middle).y).toBeLessThan(-0.99);
    expect(bent(flatPoint(middle)).y).toBeGreaterThan(flatPoint(middle).y + 8);
  });

  test('沿路前進時位置與方向都連續，沒有瞬間跳動', () => {
    for (const lateral of [-9, 0, 9]) {
      for (let s = roll.from - 2; s < roll.to + 2; s += 0.25) {
        const [a, b] = [flatPoint(s, lateral), flatPoint(s + 0.25, lateral)];
        expect(bent(a).distanceTo(bent(b))).toBeLessThan(0.45);
        expect(upAt(s).angleTo(upAt(s + 0.25))).toBeLessThan(0.03);
      }
    }
  });

  test('護欄與標線沒有折角：每一小段的方向變化都很小', () => {
    const STEP = 0.1;
    for (const lateral of [-10, 10]) {
      let last: Vector3 | null = null;
      for (let s = roll.from; s < roll.to; s += STEP) {
        const direction = bent(flatPoint(s + STEP, lateral)).sub(bent(flatPoint(s, lateral))).normalize();
        if (last) expect(direction.angleTo(last)).toBeLessThan(0.05);
        last = direction;
      }
    }
  });

  test('車輛四周的路面與車身平行，靠邊行駛時輪子不會陷進路面', () => {
    for (const lateral of [-7, 0, 7]) {
      for (let s = roll.from; s < roll.to; s += 5) {
        const backToFlat = frame(flatPoint(s, lateral)).invert();
        for (const [ds, dl] of [[1, 0.8], [1, -0.8], [-1, 0.8], [-1, -0.8]]) {
          const wheel = flatPoint(s + ds, lateral + dl);
          // 曲面本身的弧度約 7 公分，遠小於輪胎半徑 36 公分
          expect(Math.abs(bent(wheel).applyMatrix4(backToFlat).y - wheel.y)).toBeLessThan(0.08);
        }
      }
    }
  });

  test('只旋轉與移動，不會放大或左右相反', () => {
    for (let s = roll.from; s < roll.to; s += 7) expect(frame(flatPoint(s, 5, 2)).determinant()).toBeCloseTo(1, 4);
  });

  test('鏡頭跟著路面翻轉，離開路段後恢復', () => {
    const camera = new PerspectiveCamera();
    camera.position.copy(flatPoint(middle, 0, 3));
    roll.carry(camera);
    expect(new Vector3(0, 1, 0).applyQuaternion(camera.quaternion).y).toBeLessThan(-0.99);
    const outside = new PerspectiveCamera();
    outside.position.copy(flatPoint(roll.to + 10, 0, 3));
    roll.carry(outside);
    expect(outside.quaternion.w).toBe(1);
  });
});

test('路面模型彎到車輛實際行駛的曲面上，三角形中心也相差不到 3 公分', () => {
  const corners = [[-8, 0], [8, 0], [8, 2], [-8, 0], [8, 2], [-8, 2]].map(([lateral, ds]) => flatPoint(middle + ds, lateral));
  const source = new BufferGeometry();
  source.setAttribute('position', new BufferAttribute(new Float32Array(corners.flatMap((p) => p.toArray())), 3));
  source.setAttribute('normal', new BufferAttribute(new Float32Array(corners.flatMap(() => [0, 1, 0])), 3));
  const result = bendGeometry(source, roll);
  const position = result.getAttribute('position');
  const surface: Vector3[] = [];
  for (let ds = -0.1; ds <= 2.1; ds += 0.05) for (let lateral = -8.1; lateral <= 8.1; lateral += 0.05) surface.push(bent(flatPoint(middle + ds, lateral)));
  const up = upAt(middle + 1);
  for (let i = 0; i < position.count; i += 3) {
    const center = [0, 1, 2].reduce((sum, k) => sum.add(new Vector3().fromBufferAttribute(position, i + k)), new Vector3()).divideScalar(3);
    const nearest = surface.reduce((best, p) => (p.distanceToSquared(center) < best.distanceToSquared(center) ? p : best));
    expect(nearest.distanceTo(center)).toBeLessThan(0.1);
    expect(Math.abs(nearest.clone().sub(center).dot(up))).toBeLessThan(0.03);
    expect(result.getAttribute('normal').getY(i)).toBeLessThan(-0.8);
  }
});

test.each(TRACKS.map((def) => [def.name, def] as const))('%s：翻滾路段避開岔路、斷橋、無護欄處、跳台、滾動障礙與起跑區', (_, def) => {
  const t = new Track(def);
  const r = RoadRoll.of(t);
  if (!r) return;
  expect(r.from).toBeGreaterThan(40);
  expect(r.to).toBeLessThan(t.length - 60);
  for (let s = r.from; s <= r.to; s += t.main.step) {
    const i = t.main.indexAt(s);
    expect(t.main.leftOpen[i] + t.main.rightOpen[i]).toBe(0);
    expect(t.isGapAt(s)).toBe(false);
    expect(Math.abs(t.main.curvature[i])).toBeLessThan(0.02);
    expect(t.isInsideOther(t.main, t.main.px[i], t.main.py[i], t.main.pz[i], 15)).toBe(false);
  }
  const inside = (s: number): boolean => s > r.from - 5 && s < r.to + 5;
  expect(t.ramps.some((ramp) => ramp.ribbon === t.main && inside(ramp.s))).toBe(false);
  expect(def.hazards.some(({ at }) => inside(t.main.distanceAt(at)))).toBe(false);
});

test('霓虹天際有翻滾路段', () => {
  expect(roll.to - roll.from).toBeGreaterThan(120);
});
