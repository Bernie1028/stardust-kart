/** lock 尚未列入 TypeScript 的標準型別，iOS 也不支援。 */
type LockableOrientation = ScreenOrientation & { lock?(orientation: 'landscape'): Promise<void> };

/** 進入全螢幕並鎖定橫向，須在使用者手勢中呼叫。 */
export const enterImmersive = async (): Promise<void> => {
  const root = document.documentElement;
  try {
    if (!document.fullscreenElement) {
      if (!root.requestFullscreen) return;
      await root.requestFullscreen({ navigationUI: 'hide' });
    }
    await (screen.orientation as LockableOrientation | undefined)?.lock?.('landscape');
  } catch {
    // 裝置不支援或使用者拒絕都屬正常情況，直式版面同樣可以遊玩
  }
};

/** 回到選單後恢復自由旋轉。 */
export const releaseOrientation = (): void => {
  if (document.fullscreenElement) screen.orientation?.unlock?.();
};

/** 阻止瀏覽器的長按選單與雙指縮放；捲動與雙擊縮放由 CSS touch-action 處理。 */
export const guardPageGestures = (isTouch: () => boolean): void => {
  const block = (event: Event): void => {
    if (isTouch()) event.preventDefault();
  };
  document.addEventListener('contextmenu', block);
  // iOS Safari 專有事件
  document.addEventListener('gesturestart', block);
};
