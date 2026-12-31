import type { TrackDef } from '../types';

/**
 * 中階賽道：八字形立體交叉，考驗高速彎甩尾與大跳台特技。
 * 第二條岔路是架在主線正上方的高架：較快、但窄且中段沒有護欄，衝出去會落到下層繼續跑。
 */
export const EMBER_CANYON: TrackDef = {
  id: 'ember-canyon', name: '餘燼峽谷', tagline: '八字天橋與上下雙層路線', stars: 2,
  revision: 3, laps: 3, scale: 1.18, hw: 8.5, shoulder: 5, bank: 6,
  points: [
    { x: 0, z: 0, y: 1 }, { x: 0, z: 80, y: 1 }, { x: -28, z: 150, y: 4 }, { x: -95, z: 182, y: 9 },
    { x: -162, z: 145, y: 14 }, { x: -158, z: 76, y: 17 }, { x: -85, z: 46, y: 17 }, { x: -40, z: 42, y: 17, bridge: true },
    { x: 0, z: 40, y: 17, bridge: true }, { x: 40, z: 40, y: 17, bridge: true }, { x: 90, z: 52, y: 15 }, { x: 150, z: 58, y: 13 },
    { x: 200, z: 12, y: 11, hw: 9.5 }, { x: 190, z: -62, y: 8 }, { x: 138, z: -108, y: 5 }, { x: 84, z: -92, y: 3 },
    { x: 44, z: -128, y: 2 }, { x: 4, z: -92, y: 1 },
  ],
  branches: [
    { from: 11.42, to: 15.08, hw: 5.2, surface: 'dirt', aiChance: 0.25,
      points: [{ x: 179, z: 36, y: 10.6 }, { x: 185, z: 9, y: 9.1 }, { x: 176, z: -20, y: 7.5 },
        { x: 158, z: -63, y: 6 }, { x: 108, z: -84, y: 4.5 }] },
    { from: 0.75, to: 6.75, hw: 5, surface: 'road', aiChance: 0.3,
      points: [{ x: -11, z: 97, y: 1.5 }, { x: -31, z: 120, y: 3.4 }, { x: -45, z: 138, y: 9, bridge: true },
        { x: -63, z: 156, y: 15.1, bridge: true }, { x: -85, z: 175, y: 17.7, bridge: true },
        { x: -110, z: 176, y: 19.6, bridge: true, left: 'open', right: 'open' }, { x: -144, z: 160, y: 22, bridge: true, left: 'open', right: 'open' },
        { x: -163, z: 134, y: 24.1, bridge: true, left: 'open', right: 'open' }, { x: -163, z: 103, y: 25.6, bridge: true },
        { x: -147, z: 84, y: 26.3, bridge: true }, { x: -124, z: 79, y: 23.2, bridge: true }, { x: -88, z: 67, y: 19, bridge: true }, { x: -71, z: 52, y: 17 }] },
  ],
  zones: [], gaps: [],
  boostPads: [{ at: 0.9, lane: -0.4 }, { at: 6.6, lane: 0 }, { at: 12.9, lane: 0.5 }, { at: 16.6, lane: -0.4 },
    { at: 5.2, lane: 0, branch: 1 }, { at: 8.4, lane: 0, branch: 1 }],
  ramps: [{ at: 10.6, lane: 0, halfWidth: 5, length: 10, height: 2.4 }, { at: 2.6, lane: -0.5, halfWidth: 3, length: 8, height: 1.8 }],
  itemRows: [
    { at: 1.5, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 5.4, lanes: [-0.7, -0.25, 0.25, 0.7] },
    { at: 9.4, lanes: [-0.6, -0.2, 0.2, 0.6] }, { at: 15.5, lanes: [-0.7, -0.25, 0.25, 0.7] },
    { at: 11.2, lanes: [-0.45, 0.45], branch: 1 },
  ],
  coinRows: [
    { at: 0.4, lane: 0.5, count: 5 }, { at: 3.5, lane: -0.5, count: 5 }, { at: 7.6, lane: 0, count: 5 },
    { at: 10.72, lane: 0, count: 5 }, { at: 13.6, lane: 0.4, count: 4 }, { at: 2.6, lane: 0, count: 4, branch: 0 },
    { at: 6.6, lane: 0, count: 6, branch: 1 },
  ],
  hazards: [{ at: 4.4, span: 0.7, period: 5.5, phase: 0 }, { at: 13.3, span: 0.7, period: 6.5, phase: 0.4 }],
  theme: {
    id: 'canyon', skyTop: '#3b4f9e', skyHorizon: '#ffb27a', skyBottom: '#c46a4a', sunColor: '#ffe0b8', sunIntensity: 4.6,
    sunAzimuth: 300, sunElevation: 29, cloudiness: 0.45, stars: 0.05, aurora: 0,
    fogColor: '#eda77c', fogNear: 160, fogFar: 950,
    road: '#8c7f7e', line: '#ffe9c4', curbA: '#e8502e', curbB: '#ffe8c9', ground: '#dfa86c', groundAlt: '#c27a4a',
    cliff: '#b9603f', wall: '#8a5a3c', wallAccent: '#ffcf5c', exposure: 1.0, bloom: 0.55,
  },
};
