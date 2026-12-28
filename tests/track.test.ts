import { describe, expect, test } from 'vitest';
import { TRACKS } from '../src/data/tracks';
import { Track, VOID_HEIGHT } from '../src/sim/track/Track';

describe.each(TRACKS.map((def) => [def.name, new Track(def)] as const))('賽道 %s', (_name, track) => {
  const { main } = track;

  test('長度與坡度在可玩範圍內', () => {
    expect(track.length).toBeGreaterThan(850);
    expect(track.length).toBeLessThan(1700);
    for (let i = 0; i < main.count; i++) {
      const next = main.wrapIndex(i + 1);
      expect(Math.abs(main.py[next] - main.py[i]) / main.step).toBeLessThan(0.3);
    }
  });

  test('彎道半徑大於路面半寬，內側路緣不會自我重疊', () => {
    for (const ribbon of track.ribbons) {
      for (let i = 0; i < ribbon.count; i++) {
        expect(1 / Math.max(1e-6, Math.abs(ribbon.curvature[i])), `ribbon ${ribbon.id} 取樣 ${i}`).toBeGreaterThan(ribbon.hw[i] + ribbon.shoulder);
      }
    }
  });

  test('不同路段不會在同一高度重疊', () => {
    for (let i = 0; i < main.count; i += 2) {
      for (let j = i + 30; j < main.count; j += 2) {
        if (main.count - j + i < 30) continue;
        const distance = Math.hypot(main.px[i] - main.px[j], main.pz[i] - main.pz[j]);
        const needed = main.hw[i] + main.hw[j] + main.shoulder * 2;
        if (distance < needed) expect(Math.abs(main.py[i] - main.py[j]), `取樣 ${i} 與 ${j} 距離 ${distance.toFixed(1)}`).toBeGreaterThan(8);
      }
    }
  });

  test('投影往返一致', () => {
    const p = { x: 0, y: 0, z: 0 };
    for (let s = 5; s < track.length; s += 37) {
      main.pointAt(s, 3, p);
      const cursor = track.createCursor(p.x, p.z);
      cursor.index = main.indexAt(s);
      track.updateCursor(cursor, p.x, p.y, p.z);
      if (cursor.ribbon !== main) continue; // 岔路接合處可能合理地歸屬岔路
      expect(Math.abs(cursor.mainS - s)).toBeLessThan(1);
      expect(Math.abs(cursor.lateral - 3)).toBeLessThan(0.5);
    }
  });

  test('岔路比主線短或提供加速帶作為補償，且可從頭走到尾', () => {
    track.branches.forEach((branch, i) => {
      const hasPads = track.pads.some((pad) => pad.ribbon === track.branches[i].ribbon);
      expect(branch.ribbon.length < branch.span || hasPads).toBe(true);
      const p = { x: 0, y: 0, z: 0 };
      main.pointAt(branch.fromS - 10, 0, p);
      const cursor = track.createCursor(p.x, p.z);
      cursor.index = main.indexAt(branch.fromS - 10);
      track.updateCursor(cursor, p.x, p.y, p.z);
      let visited = false;
      for (let s = 0; s < branch.ribbon.length; s += 0.5) {
        branch.ribbon.pointAt(s, 0, p);
        track.updateCursor(cursor, p.x, p.y, p.z);
        visited ||= cursor.ribbon === branch.ribbon;
        expect(track.groundHeight(cursor)).toBeGreaterThan(VOID_HEIGHT);
        expect(Math.abs(track.groundHeight(cursor) - p.y)).toBeLessThan(2.2);
      }
      expect(visited).toBe(true);
    });
  });
});
