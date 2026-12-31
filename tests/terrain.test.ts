import { Texture } from 'three';
import { expect, test } from 'vitest';
import { ALL_TRACKS as TRACKS, MIRROR_TRACKS } from '../src/data/tracks';
import { DRAFT_TRACKS } from '../src/data/tracks/drafts';
import { RoadField } from '../src/render/environment/RoadField';
import { Terrain } from '../src/render/environment/Terrain';
import { THEME_TRAITS } from '../src/render/traits';
import { Track } from '../src/sim/track/Track';

const STEP = 4.5;
/** 峽谷台地的峭壁是刻意設計的，約 30 公尺。 */
const MAX_STEP = 32;
/** 極光雪峰鏡像的遠山最陡處約 32.1 公尺。 */
const MIRROR_MAX_STEP = 34;

/** 相鄰 4.5 公尺的高度差。修正前極光雪峰最大為 105 公尺，會變成垂直高牆。 */
const heightSteps = (terrain: Terrain): number[] => {
  const steps: number[] = [];
  for (let z = 0; z < terrain.sizeZ - STEP; z += STEP) {
    for (let x = 0; x < terrain.sizeX - STEP; x += STEP) {
      const h = terrain.heightAt(terrain.minX + x, terrain.minZ + z);
      steps.push(Math.abs(terrain.heightAt(terrain.minX + x + STEP, terrain.minZ + z) - h), Math.abs(terrain.heightAt(terrain.minX + x, terrain.minZ + z + STEP) - h));
    }
  }
  return steps.sort((a, b) => a - b);
};

// 懸在空中或室內的賽道沒有地形
test.each([...TRACKS, ...DRAFT_TRACKS].filter((def) => !THEME_TRAITS[def.theme.id].floating).map((def) => [def.name, def] as const))('%s 的地形沒有垂直高牆，也不會蓋住路面', (_name, def) => {
  const track = new Track(def);
  const terrain = new Terrain(def.theme, new RoadField(track), new Texture());
  const steps = heightSteps(terrain);
  expect(steps[steps.length - 1]).toBeLessThan(MIRROR_TRACKS.includes(def) ? MIRROR_MAX_STEP : MAX_STEP);
  for (const ribbon of track.ribbons) {
    for (let i = 0; i < ribbon.count; i += 5) expect(terrain.heightAt(ribbon.px[i], ribbon.pz[i])).toBeLessThan(ribbon.py[i] + 0.3);
  }
});
