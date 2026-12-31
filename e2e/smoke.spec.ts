import { expect, test } from '@playwright/test';
import { GRAND_PRIX, TRACKS } from '../src/data/tracks';
import { drive, expectScenery, isAudioWarning, openTitle, startRace, useLowQuality, watchErrors } from './game';

/** 故障確實發生過，而且只提醒一次、沒有其他錯誤。 */
const expectOnlyAudioWarning = (errors: readonly string[]): void => {
  expect(errors.filter((text) => !isAudioWarning(text))).toEqual([]);
  expect(errors).toHaveLength(1);
};

test('預設畫質能進入標題，並開啟設定與操作說明', async ({ page }) => {
  const errors = watchErrors(page);
  await openTitle(page);
  await expectScenery(page);
  for (const name of ['設定', '操作說明']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('heading', { name })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.title-screen')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

for (const track of TRACKS) {
  test(`${track.name}：能開始比賽、前進、暫停並離開`, async ({ page }) => {
    const errors = watchErrors(page);
    await useLowQuality(page);
    await openTitle(page);
    await startRace(page, track.name);
    // 還沒撿到道具時，道具欄縮在角落
    await expect(page.locator('.hud-item-0')).toHaveClass(/is-empty/);
    await drive(page);
    await expectScenery(page);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '離開比賽' }).click();
    await expect(page.locator('.title-screen')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('瀏覽器不支援音訊時，仍可無聲遊玩', async ({ page }) => {
  const errors = watchErrors(page);
  await useLowQuality(page);
  await page.addInitScript(() => Reflect.deleteProperty(window, 'AudioContext'));
  await openTitle(page);
  await startRace(page, TRACKS[0].name);
  await drive(page);
  expectOnlyAudioWarning(errors);
});

test('音效在播放途中故障時，比賽不會中斷', async ({ page }) => {
  const errors = watchErrors(page);
  await useLowQuality(page);
  await openTitle(page);
  await startRace(page, TRACKS[0].name);
  expect(errors).toEqual([]);
  // 每個音效都會建立聲像節點
  await page.evaluate(() => {
    BaseAudioContext.prototype.createStereoPanner = () => {
      throw new Error('音訊裝置中斷');
    };
  });
  await page.keyboard.press('Space', { delay: 200 });
  await expect.poll(() => errors.length).toBeGreaterThan(0);
  await drive(page);
  expectOnlyAudioWarning(errors);
});

test('不支援 WebGL 2 時顯示說明與重新載入', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/');
  await expect(page.locator('.fatal')).toContainText('WebGL 2');
  await expect(page.getByRole('button', { name: '重新載入' })).toBeVisible();
});

test('更版後開啟遊戲，舊版資料會從設備刪除，獎盃與其他網站的資料保留', async ({ page }) => {
  const errors = watchErrors(page);
  const track = TRACKS[0].id;
  await page.addInitScript((id) => {
    localStorage.setItem('stardust-kart/save-v1', JSON.stringify({ settings: { quality: 'low' }, trophies: { normal: 1 }, bestTimes: { [id]: { time: 80, version: '1.2' } } }));
    localStorage.setItem(`stardust-kart/ghost-v1/${id}`, JSON.stringify({ character: 'kiro', time: 80, version: '1.2', frames: [0, 0, 0, 0] }));
    localStorage.setItem('other-site', 'keep');
  }, track);
  await openTitle(page);
  const stored = await page.evaluate(() => ({ ...localStorage }));
  expect(Object.keys(stored).sort()).toEqual(['other-site', 'stardust-kart/save-v1']);
  expect(JSON.parse(stored['stardust-kart/save-v1'])).toMatchObject({ bestTimes: {}, trophies: { normal: 1 } });
  expect(errors).toEqual([]);
});

test('計時挑戰顯示下一面獎牌，開場列出全部門檻；沒有紀錄時由示範車帶路', async ({ page }) => {
  const errors = watchErrors(page);
  await useLowQuality(page);
  await openTitle(page);
  await page.getByRole('button', { name: '計時挑戰' }).click();
  await page.locator('.char-card').first().click();
  for (const { name, tracks } of [...GRAND_PRIX].reverse()) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.locator('.track-card strong')).toHaveText(tracks.map((track) => track.name));
    await expect(page.locator('.medal-goal')).toHaveCount(tracks.length);
  }
  await page.locator('.track-card').first().click();
  await expect(page.locator('.intro-screen .medal')).toHaveCount(3);
  await page.keyboard.press('Enter');
  await expect(page.locator('.hud-goal')).toContainText('示範車');
  await expect(page.locator('.hud-time')).not.toHaveText('0:00.000');
  await drive(page);
  expect(errors).toEqual([]);
});

test('選擇第二個盃賽後，從它的第一戰開始', async ({ page }) => {
  const errors = watchErrors(page);
  const [, { name, tracks }] = GRAND_PRIX;
  await useLowQuality(page);
  await openTitle(page);
  await page.getByRole('button', { name: /^大獎賽/ }).click();
  await page.locator('.char-card').first().click();
  await page.getByRole('button', { name, exact: true }).click();
  await expect(page.locator('.course li')).toContainText(tracks.map((track) => track.name));
  await page.getByRole('button', { name: '開始大獎賽' }).click();
  await expect(page.locator('.intro-screen small')).toHaveText(`${name} 第 1 戰`);
  await expect(page.locator('.intro-screen h1')).toHaveText(tracks[0].name);
  await page.keyboard.press('Enter');
  await expect(page.locator('.hud-time')).not.toHaveText('0:00.000');
  await drive(page);
  expect(errors).toEqual([]);
});

test('獎盃顯示在所選盃賽的難度按鈕上，並提示下一顆星', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('stardust-kart/save-v1', JSON.stringify({ settings: { quality: 'low' }, trophies: { normal: 1, 'wonder/easy': 2 }, stars: { normal: 3 } })));
  await openTitle(page);
  await page.getByRole('button', { name: /^大獎賽/ }).click();
  await page.locator('.char-card').first().click();
  const level = (name: string) => page.getByRole('group', { name: '難度' }).getByRole('button', { name });
  await expect(level('標準')).toHaveAccessibleName(/金盃/);
  await expect(page.locator('.star-goal')).not.toContainText('下一顆');
  await page.getByRole('button', { name: GRAND_PRIX[1].name, exact: true }).click();
  await expect(level('標準')).toHaveAccessibleName(/尚未獲得獎盃/);
  await expect(level('休閒')).toHaveAccessibleName(/銀盃/);
  await expect(page.locator('.star-goal')).toContainText('下一顆');
});

test('奪冠前不顯示鏡像開關；奪冠後能切換並開始比賽', async ({ page }) => {
  const errors = watchErrors(page);
  const mirror = page.getByRole('button', { name: /^鏡像/ });
  const toTracks = async (): Promise<void> => {
    await openTitle(page);
    await page.getByRole('button', { name: '單場競速' }).click();
    await page.locator('.char-card').first().click();
  };
  await useLowQuality(page);
  await toTracks();
  await expect(page.locator('.track-card')).toHaveCount(GRAND_PRIX[0].tracks.length);
  await expect(mirror).toHaveCount(0);

  await page.addInitScript(() => localStorage.setItem('stardust-kart/save-v1', JSON.stringify({ settings: { quality: 'low' }, trophies: { easy: 1 } })));
  await toTracks();
  await mirror.click();
  await expect(mirror).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.track-card').first().click();
  await expect(page.locator('.intro-screen h1')).toHaveText(`${TRACKS[0].name}・鏡像`);
  await page.keyboard.press('Enter');
  await expect(page.locator('.hud-time')).not.toHaveText('0:00.000');
  await drive(page);
  expect(errors).toEqual([]);
});
