import { defineConfig } from '@playwright/test';

const PORT = 4199;
const useSoftware = Boolean(process.env.CI ?? process.env.SOFTWARE);

/** 以 Chrome 開啟建置後的正式版；執行前須先 npm run build。 */
export default defineConfig({
  testDir: 'e2e',
  // 軟體繪圖很慢，遊戲時間會跟著變慢
  timeout: useSoftware ? 360_000 : 90_000,
  expect: { timeout: useSoftware ? 150_000 : 45_000 },
  fullyParallel: true,
  // 軟體繪圖本身就會用滿所有核心
  workers: useSoftware ? 1 : 2,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: 'chrome',
    // 一般桌面大小；太小時不同系統的字型會讓按鈕互相遮住
    viewport: { width: 1280, height: 720 },
    // 軟體繪圖的速度取決於像素數，降低密度不影響版面
    deviceScaleFactor: useSoftware ? 0.25 : 1,
    // 畫面卡住時盡快失敗，不必等到整項逾時
    actionTimeout: useSoftware ? 60_000 : 20_000,
    screenshot: 'only-on-failure',
    // CI 沒有顯示卡與音效裝置，改用軟體繪圖與虛擬音訊；SOFTWARE=1 可在本機重現
    launchOptions: { args: useSoftware ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-audio-output'] : [] },
  },
  webServer: { command: `npx vite preview --port ${PORT} --strictPort`, port: PORT },
});
