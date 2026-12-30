/** 讀寫瀏覽器的 localStorage。無痕模式或空間不足時會失敗，遊戲仍照常進行。 */
const attempt = <T>(action: () => T, fallback: T, message: string): T => {
  try {
    return action();
  } catch (error) {
    console.warn(message, error);
    return fallback;
  }
};

export const readItem = (key: string): string | null => attempt(() => localStorage.getItem(key), null, '無法讀取本機儲存空間');

export const writeItem = (key: string, value: string): void => attempt(() => localStorage.setItem(key, value), undefined, '無法寫入本機儲存空間');

export const removeItem = (key: string): void => attempt(() => localStorage.removeItem(key), undefined, '無法清除本機儲存空間');

/** 同網域可能還有其他網站的資料，因此只列出指定開頭的鍵。 */
export const keysWithPrefix = (prefix: string): string[] =>
  attempt(
    () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((key): key is string => key?.startsWith(prefix) ?? false),
    [], '無法讀取本機儲存空間',
  );
