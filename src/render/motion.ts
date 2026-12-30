/** 玩家在系統設定中要求減少動態效果。 */
export const prefersCalm = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
