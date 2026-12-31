import { Color, Texture, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { ALL_TRACKS } from '../src/data/tracks';
import type { TrackDef } from '../src/data/types';
import { RoadField } from '../src/render/environment/RoadField';
import { Terrain } from '../src/render/environment/Terrain';
import { WATER_LEVEL } from '../src/render/environment/Water';
import type { ParticleSpawn } from '../src/render/fx/Particles';
import { paletteFor, puffOn, spacingFor, TyreSpray, type Puff } from '../src/render/kart/tyreSpray';
import { dustDevilSpot, SAND_STRETCHES } from '../src/render/scenery/canyon';
import { surfSpots } from '../src/render/scenery/coral';
import { grainEmitters, particleShare } from '../src/render/scenery/weather';
import { QUALITY } from '../src/render/quality';
import { Track } from '../src/sim/track/Track';

const themed = (id: string): (readonly [string, TrackDef])[] => ALL_TRACKS.filter((def) => def.theme.id === id).map((def) => [def.name, def] as const);

describe('輪胎揚起的煙塵', () => {
  const ground = new Color('#123456');

  test('鬆軟路面揚塵，柏油路只有甩尾才冒煙', () => {
    const coral = paletteFor('coral', ground);
    expect(puffOn(coral, 'road', false)).toBeNull();
    expect(puffOn(coral, 'road', true)).toBe(coral.drift);
    expect(puffOn(coral, 'dirt', true)).toBe(coral.loose.dirt);
    expect(puffOn(coral, 'void', false)).toBeNull();
  });

  test('冰面揚起雪粉並濺出冰屑；沒有專屬顏色的場地使用地面色', () => {
    expect(puffOn(paletteFor('aurora', ground), 'ice', false)?.chips).toBeDefined();
    expect(puffOn(paletteFor('meadow', ground), 'offroad', false)?.color).toBe(ground);
  });

  const drive = (steps: number, distance: number, visible = 1, puff: Puff | null = paletteFor('coral', ground).drift): ParticleSpawn[] => {
    const spawned: ParticleSpawn[] = [];
    const spray = new TyreSpray({ emitSmoke: (p) => spawned.push(p), emitGlow: () => undefined });
    for (let i = 0; i <= steps; i++) spray.trace(0, 0, 0, (i / steps) * distance, puff, 30, visible);
    return spawned;
  };

  test('數量取決於行駛距離，與畫面更新率無關', () => {
    const [slow, fast] = [drive(30, 30), drive(144, 30)];
    expect(Math.abs(slow.length - fast.length)).toBeLessThanOrEqual(1);
    expect(slow.length).toBeGreaterThan(50);
  });

  test('低畫質時八輛車同時揚塵，仍留有空間給其他特效', () => {
    const { density, particles } = QUALITY.low;
    const topSpeed = 34;
    const longest = 0.7 * 1.2;
    expect((8 * 2 * topSpeed * longest) / spacingFor(density)).toBeLessThan(particles * 0.6);
  });

  test('間隔均勻，低更新率時也不會出現空隙', () => {
    const at = drive(30, 30).map(({ z }) => z).sort((a, b) => a - b);
    expect(Math.max(...at.slice(1).map((z, i) => z - at[i]))).toBeLessThan(0.8);
  });

  test('重生造成的瞬間移動、淡出的車與不揚塵的路面都不產生煙塵', () => {
    expect(drive(1, 50)).toHaveLength(0);
    expect(drive(30, 30, -1)).toHaveLength(0);
    expect(drive(30, 30, 1, null)).toHaveLength(0);
  });
});

test('減少動態效果時大幅減少粒子', () => {
  const quality = QUALITY.high;
  expect(particleShare({ quality, calm: true })).toBeLessThan(particleShare({ quality, calm: false }) / 2);
});

describe.each(themed('coral'))('%s 的浪花', (_name, def) => {
  const track = new Track(def);
  const field = new RoadField(track);
  const terrain = new Terrain(def.theme, field, new Texture());
  const spots = surfSpots({ track, terrain });

  test('沿海路段有浪花，數量在效能預算內', () => {
    expect(spots.length).toBeGreaterThan(8);
    expect(spots.length).toBeLessThanOrEqual(26);
  });

  test('都從護欄外的海面拋起，並朝外散落', () => {
    for (const { at, direction } of spots) {
      expect(terrain.heightAt(at.x, at.z)).toBeLessThan(WATER_LEVEL);
      const edge = field.query(at.x, at.z, true, { edge: 0, height: 0 }).edge;
      expect(edge).toBeGreaterThan(0);
      expect(field.query(at.x + direction!.x * 3, at.z + direction!.z * 3, true, { edge: 0, height: 0 }).edge).toBeGreaterThan(edge);
    }
  });
});

describe.each(themed('canyon'))('%s 的風沙', (_name, def) => {
  const track = new Track(def);
  const field = new RoadField(track);

  test('不經過岔路入口與出口，以免洩漏捷徑', () => {
    for (const { from, to } of SAND_STRETCHES) {
      for (const branch of def.branches) for (const end of [branch.from, branch.to]) expect(end > from && end < to).toBe(false);
    }
  });

  test('顆粒散布在路面範圍內', () => {
    for (const stretch of SAND_STRETCHES) {
      for (const { at } of grainEmitters({ track }, stretch, new Vector3(1, 0, 0))) expect(field.query(at.x, at.z, true, { edge: 0, height: 0 }).edge).toBeLessThan(1);
    }
  });

  test('沙捲風在遠離所有路面的外側', () => {
    const spot = dustDevilSpot({ track, field });
    expect(spot).not.toBeNull();
    expect(field.query(spot!.x, spot!.z, true, { edge: 0, height: 0 }).edge).toBeGreaterThan(35);
  });
});
