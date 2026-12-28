import { CHARACTERS } from '../data/characters';
import type { DifficultyId } from '../data/types';
import type { QualityId } from '../render/quality';
import type { SteerSensitivity } from './TouchInput';

export interface GhostData {
  readonly character: string;
  readonly time: number;
  /** 依固定間隔取樣的 [x, y, z, yaw] 平坦陣列。 */
  readonly frames: readonly number[];
}

export interface Settings {
  readonly music: number;
  readonly sfx: number;
  readonly quality: QualityId;
  readonly autoAccelerate: boolean;
  readonly steerSensitivity: SteerSensitivity;
  /** 觸控的搖桿移到右手、按鈕移到左手。 */
  readonly swapHands: boolean;
}

export interface SaveState {
  readonly settings: Settings;
  readonly character: string;
  readonly difficulty: DifficultyId;
  /** 計時賽最佳時間（秒），以賽道編號為鍵。 */
  readonly bestTimes: Readonly<Record<string, number>>;
  /** 大獎賽最佳名次，以難度為鍵。 */
  readonly trophies: Readonly<Record<string, number>>;
}

/** 每筆影格的欄位數：x、y、z、yaw。 */
export const GHOST_STRIDE = 4;

const KEY = 'stardust-kart/save-v1';
const GHOST_KEY = 'stardust-kart/ghost-v1/';

const DEFAULT: SaveState = {
  settings: { music: 0.7, sfx: 0.8, quality: 'high', autoAccelerate: false, steerSensitivity: 'medium', swapHands: false },
  character: 'kiro', difficulty: 'normal', bestTimes: {}, trophies: {},
};

/** 手機的繪圖效能較低，第一次遊玩時預設中等畫質。 */
const TOUCH_DEFAULT: SaveState = { ...DEFAULT, settings: { ...DEFAULT.settings, quality: 'medium' } };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const ratio = (v: unknown, fallback: number): number => (typeof v === 'number' && v >= 0 && v <= 1 ? v : fallback);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const positiveNumbers = (v: unknown): Record<string, number> =>
  isRecord(v) ? Object.fromEntries(Object.entries(v).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0)) : {};

/** 存檔可能來自舊版或被手動修改，逐欄驗證後才使用。 */
export const parseSave = (raw: string | null, touchDevice = false): SaveState => {
  const fallback = touchDevice ? TOUCH_DEFAULT : DEFAULT;
  if (!raw) return fallback;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    console.warn('存檔損毀，已改用預設值', error);
    return fallback;
  }
  if (!isRecord(data)) return fallback;
  const settings = isRecord(data.settings) ? data.settings : {};
  return {
    settings: {
      music: ratio(settings.music, DEFAULT.settings.music),
      sfx: ratio(settings.sfx, DEFAULT.settings.sfx),
      quality: oneOf(settings.quality, ['low', 'medium', 'high'], fallback.settings.quality),
      autoAccelerate: settings.autoAccelerate === true,
      steerSensitivity: oneOf(settings.steerSensitivity, ['low', 'medium', 'high'], DEFAULT.settings.steerSensitivity),
      swapHands: settings.swapHands === true,
    },
    character: typeof data.character === 'string' ? data.character : DEFAULT.character,
    difficulty: oneOf(data.difficulty, ['easy', 'normal', 'hard'], DEFAULT.difficulty),
    bestTimes: positiveNumbers(data.bestTimes),
    trophies: positiveNumbers(data.trophies),
  };
};

/** 角色可能在改版後移除，因此一併檢查編號是否仍存在。 */
export const parseGhost = (raw: string | null): GhostData | null => {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || !Array.isArray(data.frames)) return null;
    const { character, time, frames } = data;
    const known = CHARACTERS.some((c) => c.id === character);
    const valid = known && Number.isFinite(time) && frames.length % GHOST_STRIDE === 0 && frames.every((n) => Number.isFinite(n));
    return valid ? { character: character as string, time: time as number, frames } : null;
  } catch (error) {
    console.warn('幽靈車資料損毀，已忽略', error);
    return null;
  }
};

/** 本機存檔。寫入失敗（無痕模式、空間不足）時遊戲照常進行。 */
export class SaveStore {
  private current: SaveState;

  constructor(touchDevice = false) {
    this.current = parseSave(readItem(KEY), touchDevice);
  }

  get state(): SaveState {
    return this.current;
  }

  update(patch: Partial<SaveState>): void {
    this.current = { ...this.current, ...patch };
    writeItem(KEY, JSON.stringify(this.current));
  }

  loadGhost(trackId: string): GhostData | null {
    return parseGhost(readItem(GHOST_KEY + trackId));
  }

  saveGhost(trackId: string, ghost: GhostData): void {
    writeItem(GHOST_KEY + trackId, JSON.stringify(ghost));
  }
}

function readItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    console.warn('無法讀取本機儲存空間', error);
    return null;
  }
}

function writeItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn('無法寫入本機儲存空間', error);
  }
}
