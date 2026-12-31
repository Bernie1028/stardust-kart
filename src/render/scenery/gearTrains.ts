/** 一組依序咬合的齒輪：半徑，以及每個齒輪接在前一個的哪個方位（弧度）。 */
export interface GearTrainLayout {
  readonly radii: readonly number[];
  readonly bearings: readonly number[];
}

export const FLOOR_TRAIN: GearTrainLayout = { radii: [34, 19, 27], bearings: [0, 1.3] };
export const WALL_TRAINS: readonly GearTrainLayout[] = [
  { radii: [36, 22, 15], bearings: [0.5, -0.7] },
  { radii: [36, 22, 15], bearings: [2.6, 3.9] },
];
/** 橫切路面的齒輪與帶動它的小齒輪；小齒輪位在側下方，避開路面。 */
export const GATE_TRAIN: GearTrainLayout = { radii: [39.5, 9], bearings: [-0.42] };
