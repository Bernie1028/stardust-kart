import { describe, expect, test } from 'vitest';
import { Rng } from '../src/core/Rng';
import { ITEMS, ITEM_IDS } from '../src/data/items';
import type { ItemId } from '../src/data/types';
import { itemRow, rollItem, startRoulette } from '../src/sim/items/ItemSystem';
import { ITEM_BEHAVIORS } from '../src/sim/items/registry';
import type { Kart } from '../src/sim/kart/Kart';
import type { RaceWorld } from '../src/sim/race/RaceWorld';
import { makeWorld, record, run } from './helpers';

const started = (): RaceWorld => {
  const world = makeWorld({ playerIndex: 0, seed: 3 });
  run(world, 4, { throttle: 0 });
  return world;
};

/** 把車放到指定進度，方便製造相對位置。 */
const putAt = (world: RaceWorld, kart: Kart, s: number, lateral = 0): void => {
  const p = { x: 0, y: 0, z: 0 };
  world.track.main.pointAt(s, lateral, p);
  kart.place(p.x, p.y, p.z, world.track.main.yawAt(s));
  kart.cursor.index = world.track.main.indexAt(s);
  world.track.updateCursor(kart.cursor, p.x, p.y, p.z);
  kart.speed = 0;
  kart.lap = 0;
  kart.progress = s;
  kart.invulnerable = 0;
};

describe('道具抽選', () => {
  test('權重表完整且每個名次都能抽到東西', () => {
    for (const id of ITEM_IDS) expect(ITEMS[id].weights).toHaveLength(8);
    for (let rank = 0; rank < 8; rank++) {
      expect(ITEM_IDS.reduce((sum, id) => sum + ITEMS[id].weights[rank], 0)).toBeGreaterThan(50);
    }
  });

  test('領先者抽不到逆轉道具，末位抽不到陷阱', () => {
    const rng = new Rng(1);
    const draw = (rank: number) => new Set(Array.from({ length: 800 }, () => rollItem(rank - 1, rng)));
    const first = draw(1);
    const last = draw(8);
    (['comet', 'emp', 'prism', 'seeker'] as ItemId[]).forEach((id) => expect(first.has(id)).toBe(false));
    expect(last.has('slime')).toBe(false);
    expect(last.has('comet')).toBe(true);
  });
});

describe('泡泡盾', () => {
  const shareOf = (rank: number): number => ITEMS.shield.weights[rank - 1] / ITEM_IDS.reduce((sum, id) => sum + ITEMS[id].weights[rank - 1], 0);

  test('第一名抽到的機率不到一成五', () => expect(shareOf(1)).toBeLessThan(0.15));

  test.each([
    ['正在使用', (kart: Kart) => { kart.shield = 5; }],
    ['留在手上', (kart: Kart) => { kart.items.push({ id: 'shield', uses: 1 }); }],
  ])('%s時不會再抽到', (_label, prepare) => {
    const world = started();
    const leader = world.standings[0];
    const draws = (): Set<ItemId | null> => new Set(Array.from({ length: 200 }, () => {
      leader.rouletteItem = null;
      startRoulette(leader, world);
      return leader.rouletteItem;
    }));
    leader.items.length = 0;
    leader.shield = 0;
    expect(draws().has('shield')).toBe(true);
    prepare(leader);
    expect(draws().has('shield')).toBe(false);
  });
});

describe('依差距抽道具', () => {
  test('第一名永遠用領先者的權重，第二名以後不會', () => {
    expect(itemRow(1, 8, 0)).toBe(0);
    expect(itemRow(2, 8, 0)).toBe(1);
  });

  test('同樣墊底，被拉得越開道具越強', () => {
    expect(itemRow(8, 8, 20)).toBeLessThan(itemRow(8, 8, 400));
    expect(itemRow(8, 8, 400)).toBe(7);
  });

  test('名次尚可但被遠遠甩開時，會得到比同名次更多的幫助', () => {
    expect(itemRow(3, 8, 300)).toBeGreaterThan(itemRow(3, 8, 20));
  });

  test('第一名完賽後，落後者仍拿得到逆轉道具', () => {
    const draws = (leaderFinished: boolean): Set<ItemId | null> => {
      const world = started();
      world.karts.forEach((k, i) => putAt(world, k, 300 - i * 10));
      run(world, 1 / 60, {});
      const last = world.standings[7];
      world.standings[0].finished = leaderFinished;
      last.items.length = 0;
      return new Set(Array.from({ length: 200 }, () => {
        last.rouletteItem = null;
        startRoulette(last, world);
        return last.rouletteItem;
      }));
    };
    expect(draws(false).has('comet')).toBe(false);
    expect(draws(true).has('comet')).toBe(true);
  });

  test('單人與兩車比賽也落在權重表範圍內', () => {
    expect(itemRow(1, 1, 0)).toBe(0);
    expect(itemRow(2, 2, 9999)).toBe(7);
  });
});

describe('道具效果', () => {
  test('追蹤蜂命中前一名', () => {
    const world = started();
    const [player, target, ...rest] = world.karts;
    rest.forEach((k, i) => putAt(world, k, 700 + i * 8));
    putAt(world, target, 120);
    putAt(world, player, 60);
    player.rank = 8;
    target.rank = 7;
    const hits = record(world, 'hit');
    ITEM_BEHAVIORS.seeker.use(player, world, false);
    run(world, 4, {});
    expect(hits.some((h) => h.cause === 'seeker' && h.kart === target.id)).toBe(true);
  });

  test('雷暴只影響領先者', () => {
    const world = started();
    world.karts.forEach((k, i) => putAt(world, k, 100 + i * 20));
    const user = world.karts[4];
    ITEM_BEHAVIORS.emp.use(user, world, false);
    expect(world.karts.slice(5).every((k) => k.shrink > 0 && k.spinTime > 0)).toBe(true);
    expect(world.karts.slice(0, 5).every((k) => k.shrink === 0)).toBe(true);
  });

  test('煙火彈爆炸波及範圍內車輛', () => {
    const world = started();
    const [player, target, ...rest] = world.karts;
    rest.forEach((k, i) => putAt(world, k, 700 + i * 8));
    putAt(world, player, 60);
    putAt(world, target, 82);
    const booms = record(world, 'explosion');
    ITEM_BEHAVIORS.bomb.use(player, world, false);
    run(world, 4, {});
    expect(booms).toHaveLength(1);
  });

  test('彗星衝刺期間自動駕駛且無敵', () => {
    const world = started();
    const player = world.player!;
    player.rank = 8;
    const before = player.progress;
    ITEM_BEHAVIORS.comet.use(player, world, false);
    run(world, 4, {});
    expect(player.progress - before).toBeGreaterThan(110);
    expect(player.cursor.ribbon.count).toBeGreaterThan(0);
  });

  test('黏液留在原地並讓後車打滑；彈跳盤遇牆反彈後消失', () => {
    const world = started();
    const player = world.player!;
    putAt(world, player, 100);
    ITEM_BEHAVIORS.slime.use(player, world, false);
    expect(world.entities.some((e) => e.kind === 'slime')).toBe(true);
    player.yaw += 0.9;
    const bounces = record(world, 'bounce');
    ITEM_BEHAVIORS.disc.use(player, world, false);
    // 只追蹤自己丟出的這一顆；對手也可能在測試期間使用彈跳盤
    const disc = world.entities.find((e) => e.kind === 'disc' && e.owner === player.id)!;
    run(world, 9, {});
    expect(bounces.length).toBeGreaterThan(0);
    expect(world.entities).not.toContain(disc);
  });

  test('道具欄最多兩格，三連噴射可用三次', () => {
    const world = started();
    const player = world.player!;
    player.items.length = 0;
    player.items.push({ id: 'turbo3', uses: 3 }, { id: 'slime', uses: 1 });
    const uses = record(world, 'itemUse');
    for (let i = 0; i < 4; i++) run(world, 1 / 60, { useItem: true });
    expect(uses.filter((u) => u.kart === 0).map((u) => u.item)).toEqual(['turbo3', 'turbo3', 'turbo3', 'slime']);
    expect(player.items).toHaveLength(0);
  });
});
