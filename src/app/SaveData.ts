import { CHARACTERS } from '../data/characters';
import { ALL_TRACKS } from '../data/tracks';
import type { DifficultyId, TrackDef } from '../data/types';
import type { QualityId } from '../render/quality';
import { HANDLING_REVISION } from '../sim/kart/tuning';
import type { GpSnapshot } from '../sim/race/GrandPrix';
import { LESSONS, NO_PROGRESS, type LessonProgress } from './Coach';
import { RESULT_KEYS, restoreGrandPrix } from './gpRules';
import { keysWithPrefix, readItem, removeItem, writeItem } from './localStore';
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
  /** 大獎賽最佳名次，以 resultKey（盃賽與難度）為鍵。 */
  readonly trophies: Readonly<Record<string, number>>;
  /** 大獎賽最佳星數，以 resultKey（盃賽與難度）為鍵。 */
  readonly stars: Readonly<Record<string, number>>;
  /** 尚未比完的大獎賽。 */
  readonly grandPrix: GpSnapshot | null;
  /** 新手教學進度。 */
  readonly lessons: LessonProgress;
  /** 上次開啟遊戲的時間（毫秒），用來判斷資料是否過期；0 為未知。 */
  readonly lastOpened: number;
}

/** 每筆影格的欄位數：x、y、z、yaw。 */
export const GHOST_STRIDE = 4;

const PREFIX = 'stardust-kart/';
const KEY = `${PREFIX}save-v1`;
const GHOST_KEY = `${PREFIX}ghost-v1/`;

const DAY = 24 * 60 * 60 * 1000;
/** 超過這麼久沒開啟遊戲，所有本機資料都視為過期並刪除。 */
export const RETENTION_DAYS = 180;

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
  character: 'kiro', difficulty: 'normal', bestTimes: {}, trophies: {}, stars: {}, grandPrix: null, lessons: NO_PROGRESS, lastOpened: 0,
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
const parseResults = (v: unknown): Record<string, number> =>
  Object.fromEntries(Object.entries(positiveNumbers(v)).filter(([key]) => RESULT_KEYS.includes(key)));
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isStanding = (v: unknown): v is GpSnapshot['standings'][number] =>
  isRecord(v) && typeof v.character === 'string' && isCount(v.points) && isCount(v.gained);

/** 只檢查格式；賽程與車手是否仍存在由 restoreGrandPrix 判斷。 */
const parseGrandPrix = (v: unknown): GpSnapshot | null => {
  if (!isRecord(v)) return null;
  const { difficulty, trackIds, raceIndex, playerId, standings } = v;
  const valid = DIFFICULTY_IDS.includes(difficulty as DifficultyId) && isCount(raceIndex) && typeof playerId === 'string'
    && Array.isArray(trackIds) && trackIds.every((id) => typeof id === 'string') && Array.isArray(standings) && standings.every(isStanding);
  if (!valid) return null;
  const kept = standings.map(({ character, points, gained }) => ({ character, points, gained }));
  return { difficulty: difficulty as DifficultyId, trackIds, raceIndex, playerId, standings: kept };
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
    character: CHARACTERS.some((c) => c.id === data.character) ? (data.character as string) : DEFAULT.character,
    difficulty: oneOf(data.difficulty, DIFFICULTY_IDS, DEFAULT.difficulty),
    bestTimes: parseRecords(data.bestTimes),
    trophies: parseResults(data.trophies),
    stars: parseResults(data.stars),
    grandPrix: parseGrandPrix(data.grandPrix),
    lessons: { ...NO_PROGRESS, ...pickLessons(data.lessons) },
    lastOpened: isCount(data.lastOpened) ? data.lastOpened : 0,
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

/** 去掉不再採用的計時紀錄，以及無法接續的大獎賽進度。 */
const withoutOutdated = (save: SaveState): SaveState => ({
  ...save,
  bestTimes: Object.fromEntries(ALL_TRACKS.filter((track) => bestTimeOn(save, track) !== undefined).map(({ id }) => [id, save.bestTimes[id]])),
  grandPrix: save.grandPrix && restoreGrandPrix(save.grandPrix) ? save.grandPrix : null,
});

/** 沒有時間的舊存檔從這次開啟才起算，不會因為更新而遺失進度。 */
const isExpired = ({ lastOpened }: SaveState, now: number): boolean => lastOpened > 0 && now - lastOpened > RETENTION_DAYS * DAY;

const isJson = (raw: string): boolean => {
  try {
    return isRecord(JSON.parse(raw));
  } catch {
    // 損毀的原因已由 parseSave 記錄
    return false;
  }
};

/** 本機存檔。寫入失敗（無痕模式、空間不足）時遊戲照常進行。 */
export class SaveStore {
  private current: SaveState;

  constructor(device: DeviceTraits = {}, now = Date.now()) {
    const raw = readItem(KEY);
    const saved = parseSave(raw, device);
    const usable = raw !== null && isJson(raw) && !isExpired(saved, now);
    this.current = { ...(usable ? withoutOutdated(saved) : parseSave(null, device)), lastOpened: now };
    if (usable) writeItem(KEY, JSON.stringify(this.current));
    else if (raw !== null) removeItem(KEY);
    this.removeUnusedKeys(usable);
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

  /** 失效的資料不留在玩家的設備上：刪除舊版、損毀、過期與不再使用的內容。幽靈車必須有對應的最佳時間。 */
  private removeUnusedKeys(hasSave: boolean): void {
    const ghosts = ALL_TRACKS.filter((track) => this.current.bestTimes[track.id] && this.loadGhost(track));
    const inUse = new Set([...(hasSave ? [KEY] : []), ...ghosts.map(({ id }) => GHOST_KEY + id)]);
    for (const key of keysWithPrefix(PREFIX)) if (!inUse.has(key)) removeItem(key);
  }

  saveGhost(trackId: string, ghost: GhostData): void {
    writeItem(GHOST_KEY + trackId, JSON.stringify(ghost));
  }
}
