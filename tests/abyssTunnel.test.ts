import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DRAFT_TRACKS } from '../src/data/tracks/drafts';
import { TUNNEL, tunnelBlocks, tunnelOpenings } from '../src/render/scenery/abyssTunnel';
import { Track } from '../src/sim/track/Track';

const track = new Track(DRAFT_TRACKS.find((t) => t.id === 'sunken-temple')!);
const { main } = track;
/** 鏡頭高度 2.95 公尺，再加上晃動、展示機位與彈跳的餘裕。 */
const CLEAR_HEIGHT = 6.5;

describe('深海遺跡的隧道', () => {
  const blocks = tunnelBlocks(track);

  it('有足夠的石塊蓋住整段路，並留下破口', () => {
    expect(blocks.length).toBeGreaterThan(300);
    expect(tunnelOpenings(track).length).toBeGreaterThanOrEqual(5);
    expect(main.distanceAt(TUNNEL.to) - main.distanceAt(TUNNEL.from)).toBeGreaterThan(170);
  });

  it('石塊不伸進車輛與鏡頭會經過的空間', () => {
    const cursor = { index: 0, u: 0, s: 0, lateral: 0, distSq: 0 };
    const p = new Vector3();
    for (const matrix of blocks) {
      for (const [x, y, z] of [-0.5, 0.5].flatMap((a) => [-0.5, 0.5].flatMap((b) => [-0.5, 0.5].map((c) => [a, b, c])))) {
        p.set(x, y, z).applyMatrix4(matrix);
        main.project(p.x, p.z, 0, Infinity, cursor);
        const road = main.py[cursor.index] + main.bank[cursor.index] * cursor.lateral;
        const inside = Math.abs(cursor.lateral) < main.hw[cursor.index] + main.shoulder;
        expect(inside && p.y < road + CLEAR_HEIGHT, `lateral ${cursor.lateral}, height ${p.y - road}`).toBe(false);
      }
    }
  });

  it('避開隱藏捷徑、跳台與道具箱', () => {
    const { def } = track;
    for (const { from, to } of def.branches) expect(TUNNEL.to < from || TUNNEL.from > to).toBe(true);
    for (const { at } of def.hammers!) expect(at > TUNNEL.from && at < TUNNEL.to).toBe(true);
    for (const { at } of [...def.ramps, ...def.itemRows]) expect(at < TUNNEL.from || at > TUNNEL.to).toBe(true);
  });
});
