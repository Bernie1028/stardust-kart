/**
 * 遊戲資料的型別。規則：data/ 只能放可以無損轉成 JSON 的純資料（由 tests/portability.test.ts 檢查），
 * 這樣換引擎時可以直接匯出沿用。
 */

export type EdgeKind = 'wall' | 'open';
export type SurfaceKind = 'road' | 'dirt' | 'ice';

/** 賽道控制點。座標單位為公尺（乘上 TrackDef.scale 之前）。 */
export interface ControlPoint {
  readonly x: number;
  readonly z: number;
  readonly y: number;
  /** 路面半寬，省略時使用賽道預設值。 */
  readonly hw?: number;
  readonly left?: EdgeKind;
  readonly right?: EdgeKind;
  /** 高架路段：地形不會貼合路面。 */
  readonly bridge?: boolean;
}

/**
 * 賽道物件的位置。
 * at：以控制點編號表示的位置，3.5 代表第 3 與第 4 個控制點之間。
 * lane：橫向位置，-1 為路面左緣、1 為右緣。
 * branch：岔路編號，省略代表主線。
 */
export interface Placement {
  readonly at: number;
  readonly lane: number;
  readonly branch?: number;
}

export interface BranchDef {
  readonly from: number;
  readonly to: number;
  readonly hw: number;
  readonly surface: SurfaceKind;
  /** AI 選擇這條岔路的機率。 */
  readonly aiChance: number;
  readonly points: readonly ControlPoint[];
}

export interface RampDef extends Placement {
  readonly halfWidth: number;
  readonly length: number;
  readonly height: number;
}

export interface ItemRowDef {
  readonly at: number;
  readonly lanes: readonly number[];
  readonly branch?: number;
}

export interface CoinRowDef extends Placement {
  readonly count: number;
}

export interface HazardDef {
  readonly at: number;
  /** 左右擺動幅度（占路面半寬的比例）。 */
  readonly span: number;
  readonly period: number;
  readonly phase: number;
}

export interface RangeDef {
  readonly from: number;
  readonly to: number;
}

export interface ZoneDef extends RangeDef {
  readonly surface: SurfaceKind;
}

/** 水流或輸送帶。left、right 為橫向範圍（-1 到 1），省略代表整個路面。 */
export interface FlowDef extends RangeDef {
  /** 每秒帶動的公尺數；負值為逆向。 */
  readonly speed: number;
  readonly left?: number;
  readonly right?: number;
  readonly branch?: number;
}

/** 定時落下的重錘。 */
export interface HammerDef {
  readonly at: number;
  readonly lane: number;
  readonly halfWidth: number;
  readonly period: number;
  readonly phase: number;
}

/** 立在路面中央的巨大齒輪：窗口輪流掃過路面，實心部分會擋住去路。 */
export interface GearGateDef {
  readonly at: number;
  /** 相鄰兩個窗口經過的間隔（秒）。 */
  readonly period: number;
  readonly phase: number;
  /** 1 代表窗口由左往右掃。 */
  readonly turn: 1 | -1;
}

/** 乳牛橫越路面的牧場通道，兩側圍欄會開門。 */
export interface CrossingDef {
  readonly at: number;
  /** 每隔這麼久（秒）走過一次，實際時刻隨機。 */
  readonly period: number;
}

/**
 * 土撥鼠隨機探頭的路段，只能設在土地上：
 * side 為主線該側（1 為右）的路邊草地，branch 為泥土岔路的編號。
 */
export type BurrowDef = RangeDef & { readonly period: number } & ({ readonly side: 1 | -1 } | { readonly branch: number });

export type ThemeId = 'coral' | 'canyon' | 'aurora' | 'neon' | 'meadow' | 'abyss' | 'clockwork' | 'orbit';

export interface ThemeDef {
  readonly id: ThemeId;
  readonly skyTop: string;
  readonly skyHorizon: string;
  readonly skyBottom: string;
  readonly sunColor: string;
  readonly sunIntensity: number;
  /** 太陽方向：方位角與仰角（度）。 */
  readonly sunAzimuth: number;
  readonly sunElevation: number;
  readonly cloudiness: number;
  readonly stars: number;
  readonly aurora: number;
  readonly fogColor: string;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly road: string;
  readonly line: string;
  readonly curbA: string;
  readonly curbB: string;
  readonly ground: string;
  readonly groundAlt: string;
  readonly cliff: string;
  readonly wall: string;
  readonly wallAccent: string;
  readonly exposure: number;
  readonly bloom: number;
}

export interface TrackDef {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly stars: 1 | 2 | 3 | 4;
  /** 路線或場上物件改變時加 1；舊的計時紀錄與幽靈車會隨之失效。 */
  readonly revision: number;
  readonly laps: number;
  readonly scale: number;
  readonly hw: number;
  readonly shoulder: number;
  readonly bank: number;
  readonly points: readonly ControlPoint[];
  readonly branches: readonly BranchDef[];
  readonly zones: readonly ZoneDef[];
  readonly gaps: readonly RangeDef[];
  readonly boostPads: readonly Placement[];
  readonly ramps: readonly RampDef[];
  readonly itemRows: readonly ItemRowDef[];
  readonly coinRows: readonly CoinRowDef[];
  readonly hazards: readonly HazardDef[];
  readonly flows?: readonly FlowDef[];
  readonly hammers?: readonly HammerDef[];
  readonly gearGates?: readonly GearGateDef[];
  readonly crossings?: readonly CrossingDef[];
  readonly burrows?: readonly BurrowDef[];
  /** 低重力的主線路段：跳得更遠、落得更慢。 */
  readonly lightGravity?: readonly RangeDef[];
  /** 畫面上繞前進方向翻滾 360 度的主線路段；不影響路線、手感與成績。 */
  readonly roll?: RangeDef;
  readonly theme: ThemeDef;
}

export type EarStyle = 'rabbit' | 'fox' | 'bear' | 'cat' | 'frog' | 'antenna' | 'horn' | 'crest';
export type KartStyle = 'classic' | 'wedge' | 'buggy';

/** 角色能力值 1（弱）到 5（強）。 */
export interface CharacterStats {
  readonly speed: number;
  readonly accel: number;
  readonly handling: number;
  readonly weight: number;
}

export interface CharacterDef {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly stats: CharacterStats;
  readonly fur: string;
  readonly furAlt: string;
  readonly paint: string;
  readonly paintAlt: string;
  readonly ears: EarStyle;
  readonly kart: KartStyle;
}

export type ItemId =
  | 'turbo' | 'turbo3' | 'disc' | 'seeker' | 'slime'
  | 'shield' | 'bomb' | 'prism' | 'emp' | 'comet';

export interface ItemDef {
  readonly id: ItemId;
  readonly name: string;
  readonly hint: string;
  readonly uses: number;
  /** 名次 1 到 8 的抽中權重。 */
  readonly weights: readonly number[];
}

export type DifficultyId = 'easy' | 'normal' | 'hard';
export type CupId = 'gold' | 'silver' | 'bronze';

export interface DifficultyDef {
  readonly id: DifficultyId;
  readonly name: string;
  readonly hint: string;
  readonly speedScale: number;
  /** AI 技術 0 到 1：影響集氣階級、反應與用道具的精準度。 */
  readonly aiSkill: number;
  /** 對手遇到每個彎願意甩尾的機率（0～1）。 */
  readonly aiDrift: number;
  /** AI 極速倍率（相對玩家）。 */
  readonly aiPace: number;
  /** 追趕機制強度。 */
  readonly rubberBand: number;
}

/** 一個盃賽，依序跑完各賽道後以總積分定名次。 */
export interface GrandPrixDef {
  readonly id: string;
  readonly name: string;
  readonly tracks: readonly TrackDef[];
}
