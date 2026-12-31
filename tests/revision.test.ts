import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { TRACKS } from '../src/data/tracks';
import type { TrackDef } from '../src/data/types';
import { HANDLING_REVISION, TUNING } from '../src/sim/kart/tuning';

/**
 * 計時紀錄與幽靈車依版本號判斷是否仍可比較，但版本號要靠人工更新，容易忘記。
 * 失敗時：若改動會影響計時成績，先把對應的 revision 加 1，再把這裡更新為訊息中的新指紋。
 */
const KNOWN: Readonly<Record<string, readonly [revision: number, fingerprint: string]>> = {
  'coral-bay': [2, 'd2f053d8ec'],
  'ember-canyon': [3, 'cec54b098e'],
  'aurora-peak': [2, 'c00438136a'],
  'neon-skyway': [2, '12f84195df'],
  'windmill-orchard': [1, '7721a3f5d7'],
  'sunken-temple': [1, 'e6d17db7c2'],
  'clockwork-factory': [1, '6e5b447a08'],
  'star-ring': [1, 'fd5c92946c'],
  handling: [3, '66ed21b893'],
};

const fingerprint = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 10);

/** 外觀（含只改畫面的翻滾路段）與介紹文字不影響成績。 */
const layoutOf = ({ theme: _theme, name: _name, tagline: _tagline, stars: _stars, revision: _revision, roll: _roll, ...layout }: TrackDef): object => layout;

test.each(TRACKS.map((track) => [track.id, track] as const))('%s 的路線與版本號一致', (id, track) => {
  expect([track.revision, fingerprint(layoutOf(track))]).toEqual(KNOWN[id]);
});

test('手感參數與版本號一致', () => {
  expect([HANDLING_REVISION, fingerprint(TUNING)]).toEqual(KNOWN.handling);
});
