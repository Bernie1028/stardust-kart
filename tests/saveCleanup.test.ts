import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { recordVersion, RETENTION_DAYS, SaveStore } from '../src/app/SaveData';
import { ALL_TRACKS as TRACKS } from '../src/data/tracks';

const SAVE = 'stardust-kart/save-v1';
const ghostKey = (id: string): string => `stardust-kart/ghost-v1/${id}`;
const [first, second] = TRACKS;

/** 以 Map 模擬瀏覽器儲存空間。 */
const fakeStorage = (entries: Record<string, string>) => {
  const data = new Map(Object.entries(entries));
  return {
    data,
    get length() { return data.size; },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
};

const NOW = 1_800_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

const open = (entries: Record<string, string>, now = NOW) => {
  const storage = fakeStorage(entries);
  vi.stubGlobal('localStorage', storage);
  return { store: new SaveStore({}, now), data: storage.data };
};
const ghost = (version: string): string => JSON.stringify({ character: 'kiro', time: 80, version, frames: [0, 0, 0, 0] });
const saved = (data: Map<string, string>) => JSON.parse(data.get(SAVE)!) as Record<string, unknown>;

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('更版', () => {
  afterEach(() => { vi.doUnmock('../src/sim/kart/tuning'); vi.doUnmock('../src/data/tracks'); vi.resetModules(); });

  /** 目前版本的玩家留下的完整資料。 */
  const current = (): Record<string, string> => ({
    [SAVE]: JSON.stringify({ trophies: { hard: 1 }, bestTimes: Object.fromEntries(TRACKS.map((t) => [t.id, { time: 90, version: recordVersion(t) }])) }),
    ...Object.fromEntries(TRACKS.map((t) => [ghostKey(t.id), ghost(recordVersion(t))])),
  });
  const openNextRelease = async (entries: Record<string, string>) => {
    const storage = fakeStorage(entries);
    vi.stubGlobal('localStorage', storage);
    vi.resetModules();
    const next = await import('../src/app/SaveData');
    new next.SaveStore();
    return storage.data;
  };

  test('手感版本加 1 後，所有賽道的紀錄與幽靈車都從設備刪除', async () => {
    vi.doMock('../src/sim/kart/tuning', async (original) => {
      const actual = await original<typeof import('../src/sim/kart/tuning')>();
      return { ...actual, HANDLING_REVISION: actual.HANDLING_REVISION + 1 };
    });
    const data = await openNextRelease(current());
    expect([...data.keys()]).toEqual([SAVE]);
    expect(saved(data)).toMatchObject({ bestTimes: {}, trophies: { hard: 1 } });
  });

  test('只有一條賽道改版時，只刪除那一條的資料', async () => {
    vi.doMock('../src/data/tracks', async (original) => {
      const actual = await original<typeof import('../src/data/tracks')>();
      return { ...actual, ALL_TRACKS: actual.ALL_TRACKS.map((t, i) => (i === 0 ? { ...t, revision: t.revision + 1 } : t)) };
    });
    const data = await openNextRelease(current());
    const kept = TRACKS.slice(1).map((t) => t.id);
    expect(Object.keys(saved(data).bestTimes as object)).toEqual(kept);
    expect([...data.keys()]).toEqual([SAVE, ...kept.map(ghostKey)]);
  });

  test('版本沒變時，再次開啟只更新開啟時間', () => {
    const { data } = open(current());
    const before = new Map(data);
    new SaveStore({}, NOW + DAY);
    expect(saved(data)).toEqual({ ...JSON.parse(before.get(SAVE)!), lastOpened: NOW + DAY });
    for (const t of TRACKS) expect(data.get(ghostKey(t.id))).toBe(before.get(ghostKey(t.id)));
  });
});

describe('開啟遊戲時清理設備上的資料', () => {
  test('刪除失效與已移除賽道的計時紀錄，保留有效紀錄、獎盃與設定', () => {
    const valid = { time: 90, version: recordVersion(first) };
    const { data } = open({
      [SAVE]: JSON.stringify({ settings: { music: 0.2 }, trophies: { normal: 1 }, stars: { normal: 3 }, bestTimes: { [first.id]: valid, [second.id]: { time: 70, version: '1.1' }, 'old-track': { time: 60, version: '1.1' } } }),
    });
    expect(saved(data)).toMatchObject({ settings: { music: 0.2 }, trophies: { normal: 1 }, stars: { normal: 3 } });
    expect(saved(data).bestTimes).toEqual({ [first.id]: valid });
  });

  test('刪除失效、損毀與已移除賽道的幽靈車，保留有效的', () => {
    const { data, store } = open({
      [SAVE]: JSON.stringify({ bestTimes: Object.fromEntries(TRACKS.map((t) => [t.id, { time: 80, version: recordVersion(t) }])) }),
      [ghostKey(first.id)]: ghost(recordVersion(first)), [ghostKey(second.id)]: ghost('1.1'),
      [ghostKey(TRACKS[2].id)]: '{oops', [ghostKey('old-track')]: ghost('2.2'),
    });
    expect([...data.keys()]).toEqual([SAVE, ghostKey(first.id)]);
    expect(store.loadGhost(first)?.time).toBe(80);
  });

  test('移除本遊戲已不使用的欄位與鍵，不碰同網域其他網站的資料', () => {
    const { data } = open({ [SAVE]: JSON.stringify({ difficulty: 'hard', legacy: 'x' }), 'stardust-kart/save-v0': 'old', 'other-app': 'keep' });
    expect([...data.keys()].sort()).toEqual(['other-app', SAVE]);
    expect(saved(data)).not.toHaveProperty('legacy');
    expect(saved(data).difficulty).toBe('hard');
  });

  test('無法接續的大獎賽進度會刪除，可接續的保留', () => {
    const standings = ['momo', 'kiro', 'taro', 'nyx', 'gero', 'volt', 'rocco', 'pip'].map((character) => ({ character, points: 1, gained: 1 }));
    const progress = { difficulty: 'normal', trackIds: TRACKS.slice(0, 4).map((t) => t.id), raceIndex: 1, playerId: 'kiro', standings };
    expect(open({ [SAVE]: JSON.stringify({ grandPrix: progress }) }).store.state.grandPrix).toEqual(progress);
    const { data } = open({ [SAVE]: JSON.stringify({ grandPrix: { ...progress, trackIds: ['old-track'] } }) });
    expect(saved(data).grandPrix).toBeNull();
  });

  test('已移除的角色、難度與多餘的欄位不會留下', () => {
    const { data } = open({ [SAVE]: JSON.stringify({ character: 'gone', trophies: { normal: 1, expert: 2 }, stars: { expert: 3 } }) });
    expect(saved(data)).toMatchObject({ character: 'kiro', trophies: { normal: 1 }, stars: {} });
    expect(data.get(SAVE)).not.toContain('expert');
  });

  test('損毀的存檔連同幽靈車一起移除，第一次開啟則不寫入任何資料', () => {
    expect(open({ [SAVE]: '{oops', [ghostKey(first.id)]: ghost(recordVersion(first)) }).data.size).toBe(0);
    expect(open({}).data.size).toBe(0);
  });

  test('瀏覽器禁止存取儲存空間時仍可開啟遊戲', () => {
    vi.stubGlobal('localStorage', new Proxy({}, { get: () => { throw new Error('blocked'); } }));
    expect(new SaveStore().state.difficulty).toBe('normal');
  });
});

describe('有效期限', () => {
  const played = (lastOpened?: number): Record<string, string> => ({
    [SAVE]: JSON.stringify({ trophies: { normal: 1 }, bestTimes: { [first.id]: { time: 80, version: recordVersion(first) } }, lastOpened }),
    [ghostKey(first.id)]: ghost(recordVersion(first)), 'other-app': 'keep',
  });

  test('超過期限沒開啟，全部刪除並從預設值開始', () => {
    const { data, store } = open(played(NOW - (RETENTION_DAYS + 1) * DAY));
    expect([...data.keys()]).toEqual(['other-app']);
    expect(store.state).toMatchObject({ trophies: {}, bestTimes: {} });
  });

  test('期限內開啟會保留資料，並重新起算', () => {
    const { data } = open(played(NOW - (RETENTION_DAYS - 1) * DAY));
    expect(data.has(ghostKey(first.id))).toBe(true);
    expect(saved(data)).toMatchObject({ trophies: { normal: 1 }, lastOpened: NOW });
  });

  test('沒有開啟時間的舊存檔從現在起算，設備時鐘被調慢也不會誤刪', () => {
    for (const at of [undefined, NOW + 400 * DAY]) expect(saved(open(played(at)).data)).toMatchObject({ trophies: { normal: 1 }, lastOpened: NOW });
  });
});
