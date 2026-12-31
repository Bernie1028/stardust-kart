import { describe, expect, test } from 'vitest';
import { CORAL_BAY } from '../src/data/tracks/coralBay';
import { WINDMILL_ORCHARD } from '../src/data/tracks/drafts/windmillOrchard';
import { mirrorOf } from '../src/data/tracks/mirror';
import type { RaceWorld } from '../src/sim/race/RaceWorld';
import type { Animal, AnimalKind } from '../src/sim/race/animals';
import { discItem, seekerItem } from '../src/sim/items/behaviors/projectiles';
import { makeSolo, makeWorld, record, run, runToEnd } from './helpers';

const ENTITY_ITEMS = { disc: discItem, seeker: seekerItem };

const only = (kind: AnimalKind) => ({ ...WINDMILL_ORCHARD, hazards: [], ...(kind === 'cow' ? { burrows: [] } : { crossings: [] }) });

/** 等到動物在路中央附近可以被撞到。 */
const waitFor = (world: RaceWorld): Animal => {
  const [animal] = world.animals.list;
  for (let i = 0; i < 60 * 90 && !(animal.raised === 1 && (animal.kind === 'groundhog' || Math.abs(animal.lateral) < 7)); i++) run(world, 1 / 60, {});
  return animal;
};

const placeBefore = (world: RaceWorld, animal: Animal, distance: number, speed: number, lift = 0): void => {
  const kart = world.player!;
  const p = { x: 0, y: 0, z: 0 };
  animal.ribbon.pointAt(animal.s - distance, animal.lateral, p);
  kart.place(p.x, p.y + lift, p.z, animal.ribbon.yawAt(animal.s));
  world.track.copyCursor(world.track.createCursor(p.x, p.z), kart.cursor);
  kart.speed = speed;
  if (lift > 0) kart.grounded = false;
};

describe.each(['cow', 'groundhog'] as const)('撞上 %s', (kind) => {
  test('車會停下來，之後可以繼續前進', () => {
    const world = makeSolo(only(kind));
    const animal = waitFor(world);
    placeBefore(world, animal, 5, 25);
    const hits = record(world, 'hit');
    run(world, 0.4, { throttle: 1 });
    expect(hits.map((e) => e.cause)).toEqual([kind]);
    expect(world.player!.speed).toBe(0);
    const { x, z } = world.player!;
    run(world, 6, { throttle: 1 });
    expect(Math.hypot(world.player!.x - x, world.player!.z - z)).toBeGreaterThan(20);
  });

  test('護盾可以抵擋一次', () => {
    const world = makeSolo(only(kind));
    placeBefore(world, waitFor(world), 5, 25);
    world.player!.shield = 5;
    const [hits, breaks] = [record(world, 'hit'), record(world, 'shieldBreak')];
    run(world, 0.4, { throttle: 1 });
    expect([hits.length, breaks.length]).toEqual([0, 1]);
    expect(world.player!.speed).toBeGreaterThan(15);
  });

  test('從上方飛越不會撞到', () => {
    const world = makeSolo(only(kind));
    placeBefore(world, waitFor(world), 4, 25, 2.4);
    const hits = record(world, 'hit');
    run(world, 0.25, { throttle: 1 });
    expect(hits).toHaveLength(0);
  });
});

/** 由動物正後方 distance 公尺處，朝它發射道具。 */
const shootAt = (world: RaceWorld, animal: Animal, kind: 'disc' | 'seeker' | 'bomb', distance: number, lift = 0.6) => {
  // 道具以發射者的位置定位，車要先停在後方
  placeBefore(world, animal, distance + 3, 0);
  const p = { x: 0, y: 0, z: 0 };
  animal.ribbon.pointAt(animal.s - distance, animal.lateral, p);
  const entity = world.spawnEntity(kind, world.player!, p.x, p.y + lift, p.z);
  const [dx, dz] = [animal.x - p.x, animal.z - p.z];
  const speed = kind === 'bomb' ? 20 : 50;
  entity.vx = (dx / Math.hypot(dx, dz)) * speed;
  entity.vz = (dz / Math.hypot(dx, dz)) * speed;
  entity.life = 5;
  return entity;
};

describe.each(['cow', 'groundhog'] as const)('飛射道具打到 %s', (kind) => {
  test.each(['disc', 'seeker'] as const)('%s 會被擋下，動物受到驚嚇', (item) => {
    const world = makeSolo(only(kind));
    const animal = waitFor(world);
    const hits = record(world, 'animalHit');
    const entity = shootAt(world, animal, item, 8);
    run(world, 0.4, {});
    expect(entity.dead).toBe(true);
    expect(hits.map((e) => e.kind)).toEqual([kind]);
    expect(kind === 'cow' ? animal.startled > 0 : animal.raised === 0).toBe(true);
  });

  test('炸彈碰到就爆炸，只算一次', () => {
    const world = makeSolo(only(kind));
    const animal = waitFor(world);
    const [blasts, hits] = [record(world, 'explosion'), record(world, 'animalHit')];
    const entity = shootAt(world, animal, 'bomb', 6);
    run(world, 0.6, {});
    expect([entity.dead, blasts.length, hits.length]).toEqual([true, 1, 1]);
  });

  test('從上方飛過的道具不受影響', () => {
    const world = makeSolo(only(kind));
    const animal = waitFor(world);
    const hits = record(world, 'animalHit');
    const entity = shootAt(world, animal, 'bomb', 6, 5);
    entity.vy = 8;
    run(world, 0.5, {});
    expect([entity.dead, hits.length]).toEqual([false, 0]);
  });
});

test.each(['disc', 'seeker'] as const)('車緊貼著乳牛發射 %s，也不會穿過去', (item) => {
  const world = makeSolo(only('cow'));
  const cow = waitFor(world);
  placeBefore(world, cow, 1.9, 0);
  const hits = record(world, 'animalHit');
  const kart = world.player!;
  ENTITY_ITEMS[item].use(kart, world, false);
  run(world, 0.1, {});
  expect(hits).toHaveLength(1);
});

test('躲在地下的土撥鼠不會擋住道具', () => {
  const world = makeSolo(only('groundhog'));
  const animal = waitFor(world);
  while (animal.raised > 0) run(world, 1 / 60, {});
  const entity = shootAt(world, animal, 'disc', 6);
  run(world, 0.25, {});
  expect(entity.dead).toBe(false);
});

test('土撥鼠被撞後土堆隨即消失，不會像要再探頭', () => {
  const world = makeSolo(only('groundhog'));
  const animal = waitFor(world);
  placeBefore(world, animal, 5, 25);
  run(world, 1.2, {});
  expect([animal.raised, animal.mound]).toEqual([0, 0]);
});

test.each([['原版', WINDMILL_ORCHARD], ['鏡像', mirrorOf(WINDMILL_ORCHARD)]])('%s的土撥鼠只從泥土或草地冒出來，不會在磚路上', (_name, def) => {
  const world = makeSolo({ ...def, crossings: [], hazards: [] });
  const { track } = world;
  const seen = new Set<string>();
  for (let i = 0; i < 60 * 60; i++) {
    run(world, 1 / 60, {});
    for (const { mound, ribbon, lateral, x, y, z } of world.animals.list) {
      if (mound === 0) continue;
      // 土堆半徑約 1.6 公尺，整個都要在土地上
      const isOnDirt = ribbon.surface === 'dirt' && !track.isInsideOther(ribbon, x, y, z, -1.6);
      const isOnGrass = Math.abs(lateral) > track.main.hw[0] + 1.6 && !track.isInsideOther(ribbon, x, y, z, -1.6);
      expect(isOnDirt || isOnGrass).toBe(true);
      seen.add(isOnDirt ? 'dirt' : 'grass');
    }
  }
  expect([...seen].sort()).toEqual(['dirt', 'grass']);
});

test('土撥鼠探頭前，土堆至少提早一秒半隆起', () => {
  const world = makeSolo(only('groundhog'));
  const [animal] = world.animals.list;
  let warned = 0;
  while (animal.raised > 0) run(world, 1 / 60, {});
  while (animal.raised === 0) {
    run(world, 1 / 60, {});
    warned = animal.mound > 0 && animal.raised === 0 ? warned + 1 / 60 : warned;
  }
  expect(warned).toBeGreaterThan(1.5);
});

const timeline = (seed: number, mode: 'race' | 'timeTrial'): string => {
  const world = makeWorld({ seed, mode, grid: [makeWorld().setup.grid[1]], playerIndex: 0 }, WINDMILL_ORCHARD);
  run(world, 4, {});
  return Array.from({ length: 12 }, () => {
    run(world, 3, {});
    return world.animals.list.map((a) => `${a.s.toFixed(1)},${a.lateral.toFixed(1)},${a.raised.toFixed(1)}`).join();
  }).join('|');
};

test('不同場次隨機，相同種子重現，計時挑戰每次都一樣', () => {
  expect(timeline(1, 'race')).toBe(timeline(1, 'race'));
  expect(timeline(1, 'race')).not.toBe(timeline(2, 'race'));
  expect(timeline(1, 'timeTrial')).toBe(timeline(2, 'timeTrial'));
});

test('乳牛由一側走到另一側，不會瞬間移動', () => {
  const world = makeSolo(only('cow'));
  const [cow] = world.animals.list;
  const seen: number[] = [];
  for (let i = 0; i < 60 * 80; i++) {
    run(world, 1 / 60, {});
    expect(Math.hypot(cow.x - cow.prevX, cow.z - cow.prevZ)).toBeLessThan(0.05);
    seen.push(cow.lateral);
  }
  expect(Math.min(...seen)).toBeLessThan(-15);
  expect(Math.max(...seen)).toBeGreaterThan(15);
});

test('對手多半能避開動物', () => {
  const hits = [3, 11, 29].map((seed) => {
    const world = makeWorld({ seed }, { ...WINDMILL_ORCHARD, hazards: [] });
    const list = record(world, 'hit');
    runToEnd(world);
    expect(world.karts.every((kart) => kart.finished)).toBe(true);
    return list.filter((e) => e.cause === 'cow' || e.cause === 'groundhog').length;
  });
  expect(Math.max(...hits)).toBeLessThan(16);
});

test('沒有設定動物的賽道不受影響，鏡像賽道保留動物', () => {
  expect(makeWorld({}, CORAL_BAY).animals.list).toHaveLength(0);
  expect(makeWorld({}, mirrorOf(WINDMILL_ORCHARD)).animals.list).toHaveLength(9);
});
