import { CHARACTERS } from '../data/characters';
import type { DifficultyId, TrackDef } from '../data/types';
import type { QualityId } from '../render/quality';
import { HANDLING_REVISION } from '../sim/kart/tuning';
import type { GpSnapshot } from '../sim/race/GrandPrix';
import { LESSONS, NO_PROGRESS, type LessonProgress } from './Coach';
import type { SteerSensitivity } from './TouchInput';

export interface GhostData {
  readonly character: string;
  readonly time: number;
  readonly version: string;
  /** 依固定間隔取樣的 [x, y, z, yaw] 平坦陣列。 */
  readonly frames: readonly number[];
}

export interface TimeRecord {
  readonly time: number;
  /** 創下紀錄時的規則版本，見 recordVersion。 */
  readonly version: string;
}

export interface Settings {
  readonly music: number;
  readonly sfx: number;
  readonly quality: QualityId;
  readonly autoAccelerate: boolean;
  readonly steerSensitivity: SteerSensitivity;
  /** 觸控的搖桿移到右手、按鈕移到左手。 */
  readonly swapHands: boolean;
  /** 手把與手機震動。 */
  readonly haptics: boolean;
}

export interface SaveState {
  readonly settings: Settings;
  readonly character: string;
  readonly difficulty: DifficultyId;
  /** 計時賽最佳時間（秒），以賽道編號為鍵。 */
  readonly bestTimes: Readonly<Record<string, TimeRecord>>;
  /** 大獎賽最佳名次，以難度為鍵。 */
  readonly trophies: Readonly<Record<string, number>>;
  /** 大獎賽最佳星數，以難度為鍵。 */
  readonly stars: Readonly<Record<string, number>>;
  /** 尚未比完的大獎賽。 */
  readonly grandPrix: GpSnapshot | null;
  /** 新手教學進度。 */
  readonly lessons: LessonProgress;
}

/** 每筆影格的欄位數：x、y、z、yaw。 */
export const GHOST_STRIDE = 4;

const KEY = 'stardust-kart/save-v1';
const GHOST_KEY = 'stardust-kart/ghost-v1/';

/** 加入版本之前的紀錄，都是在第一版規則下創下的。 */
const FIRST_VERSION = '1.1';

/** 計時紀錄只能與相同手感、相同路線的成績比較。 */
export const recordVersion = (track: TrackDef): string => `${HANDLING_REVISION}.${track.revision}`;

/** 目前規則下的最佳時間；舊版規則的紀錄視為不存在。 */
export const bestTimeOn = (save: SaveState, track: TrackDef): number | undefined => {
  const record = save.bestTimes[track.id];
  return record?.version === recordVersion(track) ? record.time : undefined;
};

const DEFAULT: SaveState = {
  settings: { music: 0.7, sfx: 0.8, quality: 'high', autoAccelerate: false, steerSensitivity: 'medium', swapHands: false, haptics: true },
  character: 'kiro', difficulty: 'normal', bestTimes: {}, trophies: {}, stars: {}, grandPrix: null, lessons: NO_PROGRESS,
};

export interface DeviceTraits {
  readonly touchDevice?: boolean;
  /** 系統要求減少動態效果。 */
  readonly calm?: boolean;
}

/** 手機的繪圖效能較低，第一次遊玩時預設中等畫質。 */
const defaultsFor = ({ touchDevice = false, calm = false }: DeviceTraits): SaveState => ({
  ...DEFAULT, settings: { ...DEFAULT.settings, quality: touchDevice ? 'medium' : DEFAULT.settings.quality, haptics: !calm },
});

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const ratio = (v: unknown, fallback: number): number => (typeof v === 'number' && v >= 0 && v <= 1 ? v : fallback);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const positiveNumbers = (v: unknown): Record<string, number> =>
  isRecord(v) ? Object.fromEntries(Object.entries(v).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0)) : {};

const pickLessons = (v: unknown): Partial<LessonProgress> => {
  const counts = positiveNumbers(v);
  return Object.fromEntries(LESSONS.filter((id) => id in counts).map((id) => [id, counts[id]]));
};

/** 舊存檔的紀錄只有秒數。 */
const parseRecord = (v: unknown): TimeRecord | null => {
  const { time, version } = isRecord(v) ? v : { time: v, version: undefined };
  if (typeof time !== 'number' || !(time > 0)) return null;
  return { time, version: typeof version === 'string' ? version : FIRST_VERSION };
};
const parseRecords = (v: unknown): Record<string, TimeRecord> => {
  if (!isRecord(v)) return {};
  return Object.fromEntries(Object.entries(v).map(([id, raw]) => [id, parseRecord(raw)] as const).filter((e): e is [string, TimeRecord] => e[1] !== null));
};

const DIFFICULTY_IDS: readonly DifficultyId[] = ['easy', 'normal', 'hard'];
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isStanding = (v: unknown): v is GpSnapshot['standings'][number] =>
  isRecord(v) && typeof v.character === 'string' && isCount(v.points) && isCount(v.gained);

/** 只檢查格式；賽程與車手是否仍存在由 GrandPrix.restore 判斷。 */
const parseGrandPrix = (v: unknown): GpSnapshot | null => {
  if (!isRecord(v)) return null;
  const { difficulty, trackIds, raceIndex, playerId, standings } = v;
  const valid = DIFFICULTY_IDS.includes(difficulty as DifficultyId) && isCount(raceIndex) && typeof playerId === 'string'
    && Array.isArray(trackIds) && trackIds.every((id) => typeof id === 'string') && Array.isArray(standings) && standings.every(isStanding);
  return valid ? { difficulty: difficulty as DifficultyId, trackIds, raceIndex, playerId, standings } : null;
};

/** 存檔可能來自舊版或被手動修改，逐欄驗證後才使用。 */
export const parseSave = (raw: string | null, device: DeviceTraits = {}): SaveState => {
  const fallback = defaultsFor(device);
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
      haptics: typeof settings.haptics === 'boolean' ? settings.haptics : fallback.settings.haptics,
    },
    character: typeof data.character === 'string' ? data.character : DEFAULT.character,
    difficulty: oneOf(data.difficulty, DIFFICULTY_IDS, DEFAULT.difficulty),
    bestTimes: parseRecords(data.bestTimes),
    trophies: positiveNumbers(data.trophies),
    stars: positiveNumbers(data.stars),
    grandPrix: parseGrandPrix(data.grandPrix),
    lessons: { ...NO_PROGRESS, ...pickLessons(data.lessons) },
  };
};

/** 角色可能在改版後移除，因此一併檢查編號是否仍存在。 */
export const parseGhost = (raw: string | null): GhostData | null => {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || !Array.isArray(data.frames)) return null;
    const { character, time, frames, version } = data;
    const known = CHARACTERS.some((c) => c.id === character);
    const valid = known && Number.isFinite(time) && frames.length % GHOST_STRIDE === 0 && frames.every((n) => Number.isFinite(n));
    return valid ? { character: character as string, time: time as number, version: typeof version === 'string' ? version : FIRST_VERSION, frames } : null;
  } catch (error) {
    console.warn('幽靈車資料損毀，已忽略', error);
    return null;
  }
};

/** 本機存檔。寫入失敗（無痕模式、空間不足）時遊戲照常進行。 */
export class SaveStore {
  private current: SaveState;

  constructor(device: DeviceTraits = {}) {
    this.current = parseSave(readItem(KEY), device);
  }

  get state(): SaveState {
    return this.current;
  }

  update(patch: Partial<SaveState>): void {
    this.current = { ...this.current, ...patch };
    writeItem(KEY, JSON.stringify(this.current));
  }

  /** 舊版路線或手感的幽靈車可能會穿牆，不再播放。 */
  loadGhost(track: TrackDef): GhostData | null {
    const ghost = parseGhost(readItem(GHOST_KEY + track.id));
    return ghost?.version === recordVersion(track) ? ghost : null;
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
