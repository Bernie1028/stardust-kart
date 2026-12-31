/** 手感改變到會影響計時成績時加 1；所有賽道的舊紀錄與幽靈車會隨之失效。 */
export const HANDLING_REVISION = 3;

/** 手感參數集中地。單位：公尺、秒、弧度。調整手感只需要改這個檔案。 */
export const TUNING = {
  radius: 1.15,
  gravity: 27,

  topSpeed: 31,
  accelRate: 0.85,
  overspeedDecay: 1.3,
  coastDecay: 0.7,
  brakeDecel: 34,
  reverseSpeed: 9,
  reverseAccel: 14,

  steerResponse: 14,
  turnRate: 0.98,
  /** 低速時轉向的最小速度比例，避免原地打轉。 */
  turnFullSpeed: 9,
  highSpeedTurnLoss: 0.14,
  /** 超過極速的部分補回多少轉向，加速時才不會衝出彎道。 */
  overspeedTurnGain: 0.8,
  grip: 15,
  /** 越高，甩尾中行進方向越快跟上方向盤。 */
  driftGrip: 7.5,
  iceGrip: 2.6,

  hopVelocity: 4.6,
  driftMinSpeed: 13,
  driftBaseTurn: 1.08,
  /** 甩尾中往內側打到底增加的轉向，與往外側打到底減少的轉向；後者大於基本值，可稍微往外修。 */
  driftSteerIn: 0.9,
  driftSteerOut: 1.25,
  driftSpeedLoss: 0.03,
  /** 放開甩尾時車頭回正的比例，避免加速瞬間衝向彎道內側。 */
  driftReleaseAlign: 0.6,
  /** 集氣達到各門檻時的加速時間。 */
  driftTiers: [
    { charge: 0.7, boost: 0.95 },
    { charge: 1.4, boost: 1.65 },
    { charge: 2.2, boost: 2.6 },
  ],
  driftInsideChargeBonus: 0.55,
  /** 甩尾轉得比這更緩就開始減少集氣，直行或往外開時歸零，避免在直線上假裝甩尾來連續加速。 */
  driftFullChargeTurn: 0.15,

  boostSpeed: 1.32,
  boostAccel: 5,
  padBoost: 0.95,
  itemBoost: 1.35,
  trickBoost: 0.75,
  draftBoost: 0.9,
  startBoost: 1.5,
  /** 倒數結束時油門已按住的時間落在此區間即可起跑加速。 */
  startWindow: [0.25, 1.15],
  startPerfect: [0.55, 0.85],
  stallTime: 1.1,

  draftMinGap: 3.5,
  draftMaxGap: 17,
  draftHalfAngle: 0.2,
  draftCharge: 1.3,

  offroadSpeed: 0.55,
  offroadDecay: 3,
  dirtSpeed: 0.9,

  wallBounce: 0.35,
  wallSpeedLoss: 0.55,
  bumpImpulse: 7,
  pushDecay: 5,

  coinMax: 10,
  coinSpeed: 0.006,
  coinsLostOnHit: 1,
  coinsLostOnFall: 2,

  spinTime: 0.8,
  spinInvulnerable: 2,
  spinDecay: 1.2,
  shrinkSpeed: 0.72,
  prismSpeed: 1.18,
  prismTime: 7,
  cometSpeed: 1.5,
  shieldTime: 10,

  groundSnap: 0.4,
  fallDepth: 9,
  respawnTime: 1.5,
  respawnHeight: 4,
} as const;

/** 角色能力值（1 到 5）換算成倍率，3 為基準。 */
export const statScale = (stat: number, perPoint: number): number => 1 + (stat - 3) * perPoint;

export const STAT_EFFECT = { speed: 0.009, accel: 0.09, handling: 0.045, weight: 0.17 } as const;
