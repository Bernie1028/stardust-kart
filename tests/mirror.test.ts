import { describe, expect, test } from 'vitest';
import { isMirrorUnlocked } from '../src/app/goals';
import { createDemoGhost } from '../src/app/demoGhost';
import { bestTimeOn, parseSave, recordVersion } from '../src/app/SaveData';
import { SIM_DT } from '../src/core/FixedLoop';
import { MEDAL_TIMES } from '../src/data/medals';
import { ALL_TRACKS, MIRROR_TRACKS, trackById, TRACKS } from '../src/data/tracks';
import { neutralInput } from '../src/sim/kart/Kart';
import { RoadField } from '../src/render/environment/RoadField';
import { CABINS_AT, cabinSpot } from '../src/render/scenery/aurora';
import { Track } from '../src/sim/track/Track';
import { makeSolo } from './helpers';

const pairs = TRACKS.map((def, i) => [def.name, def, MIRROR_TRACKS[i]] as const);
const negated = (values: Float32Array): number[] => Array.from(values, (v) => -v);
const expectClose = (actual: Float32Array, expected: readonly number[], label: string): void => {
  const worst = Math.max(...expected.map((v, i) => Math.abs(v - actual[i])));
  expect(worst, label).toBeLessThan(1e-3);
};

describe.each(pairs)('%s的鏡像', (_name, def, mirror) => {
  const [original, flipped] = [new Track(def), new Track(mirror)];

  test('每條路都左右相反，長度與高度不變', () => {
    expect(flipped.ribbons).toHaveLength(original.ribbons.length);
    original.ribbons.forEach((ribbon, i) => {
      const other = flipped.ribbons[i];
      expect(other.length).toBeCloseTo(ribbon.length, 3);
      for (const key of ['px', 'curvature', 'bank', 'racingLine'] as const) expectClose(other[key], negated(ribbon[key]), key);
      for (const key of ['pz', 'py', 'hw'] as const) expectClose(other[key], Array.from(ribbon[key]), key);
      expect(other.leftOpen).toEqual(ribbon.rightOpen);
      expect(other.rightOpen).toEqual(ribbon.leftOpen);
    });
  });

  test('加速帶、跳台、道具與金幣都移到另一側', () => {
    const lateral = (track: Track): number[] => [...track.pads, ...track.ramps].map((item) => item.lateral);
    lateral(original).forEach((value, i) => expect(lateral(flipped)[i]).toBeCloseTo(-value, 3));
    const pickups = [def, mirror].map((track) => makeSolo(track).pickups);
    expect(pickups[0].length).toBeGreaterThan(20);
    pickups[0].forEach((item, i) => {
      expect(pickups[1][i].x).toBeCloseTo(-item.x, 2);
      expect(pickups[1][i].z).toBeCloseTo(item.z, 2);
    });
  });

  test('方向盤反著打，會開出左右相反的同一趟', () => {
    const worlds = [def, mirror].map((track) => makeSolo(track));
    const run = (index: number): number[] => {
      const world = worlds[index];
      const sign = index ? -1 : 1;
      const input = { ...neutralInput(), throttle: 1 };
      const kart = world.karts[0];
      // 起跑格固定偏左，先放到對稱的位置再比較
      const { s, lateral } = kart.cursor;
      world.track.main.pointAt(s, -sign * Math.abs(lateral), kart);
      world.track.updateCursor(kart.cursor, kart.x, kart.y, kart.z);
      for (let t = 0; t < 12; t += SIM_DT) {
        input.steer = sign * Math.sin(t * 1.3) * 0.5;
        world.step(SIM_DT, input);
      }
      return [sign * kart.x, kart.y, kart.z, ...world.hazards.map((h) => sign * h.lateral)];
    };
    const [a, b] = [run(0), run(1)];
    // 擦撞護欄會放大捨入誤差，12 秒後仍應在半公尺內
    a.forEach((value, i) => expect(Math.abs(b[i] - value)).toBeLessThan(0.5));
  });

  test('示範車不失誤，並能沿用原賽道的獎牌門檻', () => {
    expect(MEDAL_TIMES[mirror.id]).toEqual(MEDAL_TIMES[def.id]);
    const { falls, pace } = createDemoGhost(mirror, 'gold');
    expect(falls).toBe(0);
    expect(pace).toBeLessThan(1.05);
  });
});

test('極光雪峰的小屋不會蓋在路上，原賽道與鏡像都一樣', () => {
  for (const def of ALL_TRACKS.filter((t) => t.theme.id === 'aurora')) {
    const track = new Track(def);
    const field = new RoadField(track);
    const spots = CABINS_AT.flatMap((at) => ([1, -1] as const).map((side) => cabinSpot({ track, field }, track.main.distanceAt(at), side)));
    expect(spots.filter((spot) => spot !== null).length).toBeGreaterThan(CABINS_AT.length);
    for (const spot of spots) if (spot) expect(field.query(spot.p.x, spot.p.z, true, { edge: 0, height: 0 }).edge).toBeGreaterThan(4);
  }
});

test('賽道編號不重複，鏡像也找得到', () => {
  expect(new Set(ALL_TRACKS.map((t) => t.id)).size).toBe(TRACKS.length * 2);
  for (const track of MIRROR_TRACKS) expect(trackById(track.id)).toBe(track);
});

test('鏡像與原賽道的紀錄分開', () => {
  const [mirror] = MIRROR_TRACKS;
  const save = parseSave(JSON.stringify({ bestTimes: { [mirror.id]: { time: 91, version: recordVersion(mirror) } } }));
  expect(bestTimeOn(save, mirror)).toBe(91);
  expect(bestTimeOn(save, TRACKS[0])).toBeUndefined();
});

test('任一難度拿到金盃才解鎖鏡像賽道', () => {
  expect(isMirrorUnlocked({ trophies: {} })).toBe(false);
  expect(isMirrorUnlocked({ trophies: { normal: 2, hard: 3 } })).toBe(false);
  expect(isMirrorUnlocked({ trophies: { easy: 1 } })).toBe(true);
});
