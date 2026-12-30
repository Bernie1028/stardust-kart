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
  'coral-bay': [1, '96101f309b'],
  'ember-canyon': [1, '4addd0c4b1'],
  'aurora-peak': [1, '6ac9c48b8f'],
  'neon-skyway': [1, '9db024504a'],
  handling: [1, 'eef5a89930'],
};

const fingerprint = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 10);

/** 外觀與介紹文字不影響成績。 */
const layoutOf = ({ theme: _theme, name: _name, tagline: _tagline, stars: _stars, revision: _revision, ...layout }: TrackDef): object => layout;

test.each(TRACKS.map((track) => [track.id, track] as const))('%s 的路線與版本號一致', (id, track) => {
  expect([track.revision, fingerprint(layoutOf(track))]).toEqual(KNOWN[id]);
});

test('手感參數與版本號一致', () => {
  expect([HANDLING_REVISION, fingerprint(TUNING)]).toEqual(KNOWN.handling);
});
