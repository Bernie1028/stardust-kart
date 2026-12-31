import { Group } from 'three';
import { expect, test } from 'vitest';
import { Rng } from '../src/core/Rng';
import { ALL_TRACKS } from '../src/data/tracks';
import { RoadField } from '../src/render/environment/RoadField';
import { addCity } from '../src/render/scenery/neon';
import { SIGN_CLEARANCE, SIGN_HEIGHT, SIGN_WIDTH, signSpot, signSpots, type Building } from '../src/render/scenery/neonSigns';
import type { SceneryContext } from '../src/render/scenery/scatter';
import { BEAM_EDGE, BEAMS, HOLOGRAM_EDGE, HOLOGRAM_SIZE, HOLOGRAM_SPACING, HOLOGRAMS, pickRoofs } from '../src/render/scenery/skyLights';
import { Track } from '../src/sim/track/Track';

const cities = ALL_TRACKS.filter((def) => def.theme.id === 'neon').map((def) => {
  const field = new RoadField(new Track(def));
  const buildings = addCity({ group: new Group(), field, rng: new Rng(1) } as unknown as SceneryContext);
  return [def.name, field, buildings] as const;
});
const edgeAt = (field: RoadField, x: number, z: number): number => field.query(x, z, true, { edge: 0, height: 0 }).edge;

test('霓虹天際與鏡像版都有城市', () => {
  expect(cities).toHaveLength(2);
});

test.each(cities)('%s：招牌數量足夠，整面都不壓路', (_name, field, buildings) => {
  const spots = signSpots(field, buildings);
  expect(spots.length).toBeGreaterThan(25);
  for (const { center, normal } of spots) {
    for (const t of [-0.5, 0, 0.5]) {
      const edge = edgeAt(field, center.x + normal.z * SIGN_WIDTH * t, center.z - normal.x * SIGN_WIDTH * t);
      expect(edge).toBeGreaterThan(SIGN_CLEARANCE - SIGN_WIDTH);
    }
  }
});

test.each(cities)('%s：招牌不超出牆面，也不埋進任何大樓', (_name, field, buildings) => {
  for (const b of buildings) {
    const spot = signSpot(field, b);
    if (!spot) continue;
    const { center } = spot;
    expect(center.y + SIGN_HEIGHT / 2).toBeLessThanOrEqual(b.wallTop);
    const buried = buildings.filter((o) => center.y < o.wallTop && Math.abs(center.x - o.x) < o.w / 2 && Math.abs(center.z - o.z) < o.d / 2);
    expect(buried).toEqual([]);
  }
});

test.each(cities)('%s：全息投影彼此分散，旋轉時不進入路面', (_name, field, buildings) => {
  const roofs = pickRoofs({ field }, buildings, HOLOGRAMS, HOLOGRAM_EDGE, HOLOGRAM_SPACING, new Rng(7));
  expect(roofs.length).toBeGreaterThanOrEqual(5);
  const top = (x: number, z: number): number => Math.max(...buildings.filter((b) => b.x === x && b.z === z).map((b) => b.top));
  for (const { roof } of roofs) expect(roof.y).toBe(top(roof.x, roof.z));
  for (const { roof } of roofs) expect(edgeAt(field, roof.x, roof.z)).toBeGreaterThan(HOLOGRAM_SIZE * 1.3);
});

test.each(cities)('%s：探照燈都找得到樓頂', (_name, field, buildings) => {
  expect(pickRoofs({ field }, buildings, BEAMS, BEAM_EDGE, 90, new Rng(19)).length).toBe(BEAMS);
});

test('離路太遠的樓不掛招牌', () => {
  const [, field] = cities[0];
  const remote: Building = { x: field.maxX + 200, z: field.maxZ + 200, w: 14, d: 14, top: 200, wallTop: 200 };
  expect(signSpot(field, remote)).toBeNull();
});
