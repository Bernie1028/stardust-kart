import type { CharacterDef, ItemId } from '../../data/types';
import type { Track, TrackCursor } from '../track/Track';
import { STAT_EFFECT, statScale } from './tuning';

/** 每步的操作輸入；玩家、AI、重播共用同一格式。 */
export interface KartInput {
  /** 0 到 1 */
  throttle: number;
  brake: number;
  /** -1（左）到 1（右） */
  steer: number;
  drift: boolean;
  useItem: boolean;
  /** 往後丟道具 */
  aimBack: boolean;
}

export const neutralInput = (): KartInput => ({
  throttle: 0, brake: 0, steer: 0, drift: false, useItem: false, aimBack: false,
});

export interface ItemSlot {
  id: ItemId;
  uses: number;
}

export interface KartOptions {
  readonly id: number;
  readonly character: CharacterDef;
  readonly isPlayer: boolean;
}

/**
 * 一輛車的完整狀態。為了避免每步配置記憶體，這是專案中刻意採用可變狀態的地方；
 * 只有 sim/ 內的系統可以寫入，其他層一律唯讀。
 */
export class Kart {
  readonly id: number;
  readonly character: CharacterDef;
  readonly isPlayer: boolean;
  readonly speedStat: number;
  readonly accelStat: number;
  readonly handlingStat: number;
  readonly mass: number;
  readonly cursor: TrackCursor;

  x = 0; y = 0; z = 0;
  yaw = 0;
  prevX = 0; prevY = 0; prevZ = 0;
  prevYaw = 0;
  /** 實際行進方向；與 yaw 的差距就是側滑。 */
  moveYaw = 0;
  speed = 0;
  vy = 0;
  pushX = 0; pushZ = 0;
  steer = 0;
  pitch = 0; roll = 0;
  grounded = true;
  falling = false;
  airTime = 0;

  hopping = false;
  driftDir = 0;
  driftCharge = 0;
  driftTier = 0;
  driftHeld = false;
  trickReady = false;
  tricked = false;

  boostTime = 0;
  boostPower = 1;
  draftCharge = 0;
  spinTime = 0;
  invulnerable = 0;
  shield = 0;
  prism = 0;
  comet = 0;
  shrink = 0;
  stall = 0;
  /** 撞上動物後停住的剩餘時間。 */
  held = 0;
  respawn = 0;
  throttleHeld = 0;

  coins = 0;
  readonly items: ItemSlot[] = [];
  rouletteTime = 0;
  rouletteItem: ItemId | null = null;

  lap = 0;
  progress = 0;
  bestProgress = 0;
  rank = 1;
  lapStart = 0;
  bestLap = Infinity;
  finished = false;
  finishTime = 0;
  /** 逆向行駛的持續時間，HUD 用來顯示警告。 */
  wrongWay = 0;
  /** 由難度與追趕機制決定的極速倍率。 */
  paceScale = 1;

  constructor(options: KartOptions, track: Track) {
    const { stats } = options.character;
    this.id = options.id;
    this.character = options.character;
    this.isPlayer = options.isPlayer;
    this.speedStat = statScale(stats.speed, STAT_EFFECT.speed);
    this.accelStat = statScale(stats.accel, STAT_EFFECT.accel);
    this.handlingStat = statScale(stats.handling, STAT_EFFECT.handling);
    this.mass = statScale(stats.weight, STAT_EFFECT.weight);
    this.cursor = track.createCursor(0, 0);
  }

  get stunned(): boolean {
    return this.spinTime > 0 || this.respawn > 0 || this.stall > 0 || this.held > 0;
  }

  get untouchable(): boolean {
    return this.prism > 0 || this.comet > 0 || this.invulnerable > 0 || this.respawn > 0;
  }

  /** 無敵衝撞狀態：碰到對手會把對方撞飛。 */
  get rushing(): boolean {
    return this.prism > 0 || this.comet > 0;
  }

  savePrevious(): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.prevYaw = this.yaw;
  }

  /** 瞬間移動，同時重設內插用的前一狀態。 */
  place(x: number, y: number, z: number, yaw: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.yaw = yaw;
    this.moveYaw = yaw;
    this.savePrevious();
  }
}
