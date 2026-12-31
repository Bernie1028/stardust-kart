import { describe, expect, test } from 'vitest';
import { SIM_DT } from '../src/core/FixedLoop';
import { EMBER_CANYON } from '../src/data/tracks/emberCanyon';
import { updateEntities } from '../src/sim/items/ItemSystem';
import { ITEM_BEHAVIORS } from '../src/sim/items/registry';
import { resolveKartCollisions, updateDraft } from '../src/sim/kart/interactions';
import type { Kart } from '../src/sim/kart/Kart';
import type { RaceWorld } from '../src/sim/race/RaceWorld';
import { CHARACTERS } from '../src/data/characters';
import { makeSolo, makeWorld, record, run } from './helpers';

const DECK = 1;
const LANDING_SECONDS = 1.6;

const deckOf = (world: RaceWorld) => world.track.branches[DECK].ribbon;

const putOnDeck = (world: RaceWorld, kart: Kart, index: number, lateral = 0, turn = 0): void => {
  const deck = deckOf(world);
  const p = { x: 0, y: 0, z: 0 };
  const s = index * deck.step;
  deck.pointAt(s, lateral, p);
  kart.place(p.x, p.y, p.z, deck.yawAt(s) + turn);
  Object.assign(kart.cursor, { ribbon: deck, index });
  world.track.updateCursor(kart.cursor, p.x, p.y, p.z);
};

const openSamples = (world: RaceWorld): number[] => {
  const deck = deckOf(world);
  return Array.from({ length: deck.count }, (_, i) => i).filter((i) => deck.leftOpen[i]);
};

describe('餘燼峽谷的上下雙層', () => {
  test('中段沒有護欄，其餘路段都有', () => {
    const open = openSamples(makeSolo(EMBER_CANYON));
    expect(open.length).toBeGreaterThan(40);
    expect(open[open.length - 1] - open[0]).toBe(open.length - 1);
  });

  test.each([[-1], [1]])('從任何無護欄處往 %i 側衝出去，都會落到下層繼續跑', (side) => {
    const world = makeSolo(EMBER_CANYON);
    const falls = record(world, 'fall');
    const kart = world.player!;
    for (const i of openSamples(world).filter((_, n) => n % 6 === 0)) {
      putOnDeck(world, kart, i, side * (deckOf(world).hw[i] - 1), side * -0.5);
      kart.speed = 30;
      expect(kart.cursor.ribbon).toBe(deckOf(world));
      const before = kart.cursor.mainS;
      run(world, LANDING_SECONDS, { throttle: 1 });
      expect(kart.cursor.ribbon, `取樣 ${i}`).toBe(world.track.main);
      expect(kart.grounded && !kart.falling, `取樣 ${i}`).toBe(true);
      expect(Math.abs(kart.y - world.track.groundHeight(kart.cursor))).toBeLessThan(0.1);
      // 換路時進度不會突然跳動
      expect(kart.cursor.mainS - before).toBeGreaterThan(0);
      expect(kart.cursor.mainS - before).toBeLessThan(80);
    }
    expect(falls).toHaveLength(0);
  });

  test('在下層跳起不會被吸到上層', () => {
    const world = makeSolo(EMBER_CANYON);
    const { main } = world.track;
    const kart = world.player!;
    const p = { x: 0, y: 0, z: 0 };
    for (const i of openSamples(world).filter((_, n) => n % 6 === 0)) {
      putOnDeck(world, kart, i);
      const s = kart.cursor.mainS;
      main.project(kart.x, kart.z, 0, Infinity, { index: 0, u: 0, s: 0, lateral: 0, distSq: 0 });
      main.pointAt(s, 3, p);
      kart.place(p.x, p.y + 6.5, p.z, main.yawAt(s));
      Object.assign(kart.cursor, { ribbon: main, index: main.indexAt(s) });
      kart.grounded = false;
      kart.speed = 5;
      for (let t = 0; t < 1.2; t += SIM_DT) {
        run(world, SIM_DT, {});
        expect(kart.cursor.ribbon).toBe(main);
      }
      expect(kart.grounded).toBe(true);
    }
  });

  /** 一台在上層，另一台在它後方 gap 公尺、下方 drop 公尺。 */
  const stacked = (gap: number, drop: number) => {
    const world = makeWorld({ grid: CHARACTERS.slice(0, 2), playerIndex: 0 }, EMBER_CANYON);
    run(world, 4, {});
    const [above, below] = world.karts;
    putOnDeck(world, above, openSamples(world)[30]);
    const { x, y, z, yaw } = above;
    below.place(x - Math.sin(yaw) * gap, y - drop, z - Math.cos(yaw) * gap, yaw);
    Object.assign(below.cursor, { ribbon: world.track.main, index: world.track.main.indexAt(above.cursor.mainS - gap) });
    world.track.updateCursor(below.cursor, below.x, below.y, below.z);
    return { world, above, below };
  };

  test.each([[9.5, false], [0, true]])('相差 %f 公尺時，尾流與碰撞是否發生：%s', (drop, touches) => {
    const draft = stacked(8, drop);
    draft.below.speed = 30;
    draft.below.boostTime = 0;
    updateDraft(draft.below, draft.world.karts, draft.world, SIM_DT);
    expect(draft.below.draftCharge > 0).toBe(touches);

    const crash = stacked(1, drop);
    const { x } = crash.above;
    resolveKartCollisions(crash.world.karts, crash.world);
    expect(crash.above.x !== x).toBe(touches);
  });

  test('下層發射的追蹤蜂會飛上去打中上層的目標', () => {
    const { world, above, below } = stacked(20, 9.5);
    const hits = record(world, 'hit');
    above.rank = 1;
    below.rank = 2;
    above.invulnerable = 0;
    above.speed = 20;
    ITEM_BEHAVIORS.seeker.use(below, world, false);
    expect(world.threatDistance(above)).toBeLessThan(30);
    for (let t = 0; t < 3 && hits.length === 0; t += SIM_DT) updateEntities(world, SIM_DT);
    expect(hits.map((e) => [e.kart, e.cause])).toEqual([[above.id, 'seeker']]);
  });

  test('下層的彈跳盤不會讓上層誤報追蹤警示', () => {
    const { world, above, below } = stacked(12, 9.5);
    ITEM_BEHAVIORS.disc.use(below, world, false);
    expect(world.threatDistance(above)).toBe(Infinity);
    expect(world.threatDistance(below)).toBe(Infinity);
  });
});
