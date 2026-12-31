import { expect, type Page } from '@playwright/test';
import { GRAND_PRIX } from '../src/data/tracks';

const SAVE_KEY = 'stardust-kart/save-v1';
/** 整片單色的畫面只會有極少數顏色。 */
const MIN_COLORS = 40;

/** GameAudio 吞下例外時的警告；聲音壞掉不會中斷遊戲，因此要另外檢查。 */
const AUDIO_WARNING = '音訊無法正常運作';
export const isAudioWarning = (text: string): boolean => text.includes(AUDIO_WARNING);

/** 收集頁面上所有錯誤與音訊警告；測試結束時應為空。 */
export const watchErrors = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => (message.type() === 'error' || isAudioWarning(message.text())) && errors.push(message.text()));
  return errors;
};

/** 軟體繪圖下使用低畫質，讓比賽能在合理時間內推進。 */
export const useLowQuality = (page: Page): Promise<unknown> =>
  page.addInitScript(([key, save]) => localStorage.setItem(key, save), [SAVE_KEY, JSON.stringify({ settings: { quality: 'low' } })] as const);

export const openTitle = async (page: Page): Promise<void> => {
  await page.goto('/');
  await expect(page.locator('.title-screen')).toBeVisible();
};

/** 從標題選單進入單場競速，直到倒數結束、比賽時間開始走。 */
export const startRace = async (page: Page, trackName: string): Promise<void> => {
  await page.getByRole('button', { name: '單場競速' }).click();
  await page.locator('.char-card').first().click();
  const cup = GRAND_PRIX.find(({ tracks }) => tracks.some((track) => track.name === trackName))!;
  await page.getByRole('button', { name: cup.name, exact: true }).click();
  await page.locator('.track-card', { hasText: trackName }).click();
  await expect(page.locator('.intro-screen')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.hud-time')).not.toHaveText('0:00.000');
};

/** 踩油門並確認車子真的在前進。 */
export const drive = async (page: Page): Promise<void> => {
  await page.keyboard.down('ArrowUp');
  await expect.poll(async () => Number(await page.locator('.hud-speed-value').textContent())).toBeGreaterThan(30);
  await page.keyboard.up('ArrowUp');
};

/** 隱藏介面後計算 3D 畫面的顏色數，黑畫面或整片單色都會失敗。 */
export const expectScenery = async (page: Page): Promise<void> => {
  const shot = await page.screenshot({ style: '#ui, #hud, #curtain { visibility: hidden !important; } #ui *, #hud * { visibility: hidden !important; }' });
  const colors = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 36;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data: pixels } = context.getImageData(0, 0, canvas.width, canvas.height);
    const seen = new Set<number>();
    for (let i = 0; i < pixels.length; i += 4) seen.add(((pixels[i] >> 4) << 8) | ((pixels[i + 1] >> 4) << 4) | (pixels[i + 2] >> 4));
    return seen.size;
  }, shot.toString('base64'));
  expect(colors).toBeGreaterThan(MIN_COLORS);
};
