import type { TrackDef } from '../../types';

/** 草稿：終盤賽道。低重力長跳接連飛越斷口，最後以翻滾跑道收尾。 */
export const STAR_RING: TrackDef = {
  id: 'star-ring', name: '星環軌道', tagline: '低重力長跳與翻滾跑道', stars: 4,
  revision: 1, laps: 3, scale: 1.12, hw: 9.5, shoulder: 1.6, bank: 6,
  points: [
    { x: 0, z: 0, y: 50, bridge: true }, { x: -11, z: 50, y: 50.5, bridge: true }, { x: -41, z: 91, y: 52, bridge: true },
    { x: -85, z: 117, y: 54.2, bridge: true }, { x: -135, z: 126, y: 56.8, bridge: true }, { x: -185, z: 116, y: 59.3, bridge: true },
    { x: -227, z: 86, y: 61.4, bridge: true }, { x: -248, z: 40, y: 62.7, bridge: true }, { x: -240, z: -9, y: 63, bridge: true },
    { x: -201, z: -42, y: 61.9, bridge: true }, { x: -151, z: -40, y: 59.6, bridge: true }, { x: -124, z: 0, y: 56.5, bridge: true },
    { x: -151, z: 40, y: 53.4, bridge: true }, { x: -201, z: 42, y: 51.1, bridge: true }, { x: -240, z: 9, y: 50, bridge: true },
    { x: -248, z: -40, y: 50, bridge: true }, { x: -227, z: -86, y: 50, bridge: true }, { x: -185, z: -116, y: 50, bridge: true },
    { x: -135, z: -126, y: 50, bridge: true }, { x: -85, z: -117, y: 50, bridge: true }, { x: -41, z: -91, y: 50, bridge: true },
    { x: -11, z: -50, y: 50, bridge: true },
  ],
  branches: [
    { from: 1.1, to: 6.3, hw: 5.4, surface: 'road', aiChance: 0.3,
      points: [{ x: -38, z: 72, y: 51.5, bridge: true }, { x: -84, z: 92, y: 53.8, bridge: true }, { x: -146, z: 95, y: 57, bridge: true }, { x: -200, z: 84, y: 60, bridge: true }] },
  ],
  zones: [], gaps: [{ from: 6.62, to: 6.97 }, { from: 15.35, to: 15.62 }],
  boostPads: [{ at: 0.5, lane: 0 }, { at: 6.01, lane: 0 }, { at: 14.69, lane: 0 }, { at: 20.6, lane: 0.4 }],
  ramps: [
    { at: 6.37, lane: 0, halfWidth: 9.5, length: 11, height: 2.2 }, { at: 15.15, lane: 0, halfWidth: 9.5, length: 11, height: 2.6 },
  ],
  itemRows: [
    { at: 0.8, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 6.5, lanes: [-0.7, -0.25, 0.25, 0.7] },
    { at: 9.6, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 13.2, lanes: [-0.7, -0.25, 0.25, 0.7] },
  ],
  coinRows: [
    { at: 0.3, lane: 0.4, count: 5 }, { at: 3.5, lane: -0.4, count: 5 }, { at: 6.67, lane: 0, count: 5 },
    { at: 12, lane: 0.5, count: 5 }, { at: 17.5, lane: 0, count: 5 }, { at: 1.4, lane: 0, count: 5, branch: 0 },
  ],
  hazards: [{ at: 4, span: 0.7, period: 5, phase: 0.3 }],
  lightGravity: [{ from: 5.94, to: 15.97 }],
  roll: { from: 16.7, to: 19.8 },
  theme: {
    id: 'orbit', skyTop: '#000002', skyHorizon: '#020409', skyBottom: '#010206', sunColor: '#fffaf0', sunIntensity: 4.6, sunAzimuth: 238, sunElevation: 38,
    cloudiness: 0, stars: 1.4, aurora: 0, fogColor: '#05070e', fogNear: 420, fogFar: 2200, road: '#dde2ea', line: '#ff7a2a', curbA: '#2f6fe0', curbB: '#f4f7fb',
    ground: '#aab3c0', groundAlt: '#8e98a8', cliff: '#6d7788', wall: '#dfe5ee', wallAccent: '#46a8ff', exposure: 0.95, bloom: 0.7,
  },
};
