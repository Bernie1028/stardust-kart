import { describe, expect, test } from 'vitest';
import { TRACKS } from '../src/data/tracks';
import { DRAFT_TRACKS } from '../src/data/tracks/drafts';
import { Junctions } from '../src/render/track/junction';
import { Track } from '../src/sim/track/Track';

const ALL = [...TRACKS, ...DRAFT_TRACKS].map((def) => [def.name, def] as const);

describe.each(ALL)('%s 的岔路接合', (_name, def) => {
  const track = new Track(def);
  const junctions = new Junctions(track);
  const { main } = track;

  test('岔路兩端完全藏在主線路面內，由主線負責顯示', () => {
    for (const { ribbon } of track.branches) {
      for (const i of [0, ribbon.count - 1]) {
        for (const side of [-1, 1]) expect(junctions.isInside(ribbon, i, side * ribbon.hw[i], 0)).toBe(true);
      }
    }
  });

  test('岔路中段與主線分開，不會被裁掉', () => {
    for (const { ribbon } of track.branches) expect(junctions.isInside(ribbon, ribbon.count >> 1, 0, 0)).toBe(false);
  });

  test('主線只在入口與出口讓開路緣，其餘路段保持完整', () => {
    const opened = Array.from({ length: main.count }, (_, i) => [-1, 1].some((side) => junctions.isInside(main, i, side * main.hw[i], 0)));
    const share = opened.filter(Boolean).length / main.count;
    expect(share).toBeGreaterThan(0.01);
    expect(share).toBeLessThan(0.2);
  });
});
