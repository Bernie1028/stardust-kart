import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 60_000,
    coverage: {
      // 渲染 / 音訊 / UI 依賴瀏覽器，由實機驗證；純邏輯層要求 80%+
      include: ['src/core/**', 'src/sim/**', 'src/data/**'],
      thresholds: { lines: 80, functions: 80, statements: 80 },
    },
  },
});
