import type { ControlPoint, Placement, TrackDef } from '../types';

const SUFFIX = '-mirror';

export const mirrorId = (id: string): string => id + SUFFIX;

/** 避免產生 -0，否則資料無法無損轉成 JSON。 */
const flip = (value: number): number => (value === 0 ? 0 : -value);

const flipPoint = ({ x, left, right, ...point }: ControlPoint): ControlPoint =>
  ({ ...point, x: flip(x), ...(right && { left: right }), ...(left && { right: left }) });

const flipLane = <T extends Placement>(item: T): T => ({ ...item, lane: flip(item.lane) });

/**
 * 左右相反的賽道。由原賽道換算，因此原賽道改版時鏡像會一起改版。
 * 長度、坡度與物件間距都不變，獎牌門檻可以沿用。
 */
export const mirrorOf = (def: TrackDef): TrackDef => ({
  ...def,
  id: mirrorId(def.id),
  name: `${def.name}・鏡像`,
  points: def.points.map(flipPoint),
  branches: def.branches.map((branch) => ({ ...branch, points: branch.points.map(flipPoint) })),
  boostPads: def.boostPads.map(flipLane),
  ramps: def.ramps.map(flipLane),
  itemRows: def.itemRows.map((row) => ({ ...row, lanes: row.lanes.map(flip) })),
  coinRows: def.coinRows.map(flipLane),
  // 擺動相差半個週期，就是往反方向擺
  hazards: def.hazards.map((hazard) => ({ ...hazard, phase: (hazard.phase + 0.5) % 1 })),
  ...(def.flows && { flows: def.flows.map((flow) => ({ ...flow, left: flip(flow.right ?? 1), right: flip(flow.left ?? -1) })) }),
  ...(def.hammers && { hammers: def.hammers.map((hammer) => ({ ...hammer, lane: flip(hammer.lane) })) }),
  ...(def.gearGates && { gearGates: def.gearGates.map((gate) => ({ ...gate, turn: gate.turn === 1 ? -1 as const : 1 as const })) }),
  ...(def.burrows && { burrows: def.burrows.map((burrow) => ('side' in burrow ? { ...burrow, side: burrow.side === 1 ? -1 as const : 1 as const } : burrow)) }),
  theme: { ...def.theme, sunAzimuth: flip(def.theme.sunAzimuth) },
});
