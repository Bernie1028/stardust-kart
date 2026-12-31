import type { TrackDef } from '../../types';

/** 草稿：直線接急彎的技術賽道。輸送帶要選邊，重錘要看時機；大跳台要飛越斷口，並從斷口中央大齒輪的窗口穿過。 */
export const CLOCKWORK_FACTORY: TrackDef = {
  id: 'clockwork-factory', name: '發條工廠', tagline: '閃過重錘，飛越齒輪', stars: 3,
  revision: 1, laps: 3, scale: 1.2, hw: 9, shoulder: 1.6, bank: 5,
  points: [
    { x: 0, z: 0, y: 40, bridge: true }, { x: 0, z: 95, y: 40, bridge: true }, { x: 35, z: 140, y: 41, bridge: true }, { x: 90, z: 130, y: 43, bridge: true },
    { x: 115, z: 80, y: 45, bridge: true }, { x: 150, z: 40, y: 46, bridge: true }, { x: 205, z: 55, y: 46, bridge: true }, { x: 235, z: 105, y: 46, bridge: true },
    { x: 285, z: 125, y: 45, bridge: true }, { x: 325, z: 85, y: 43, bridge: true }, { x: 318, z: 20, y: 42, bridge: true }, { x: 278, z: -34, y: 41, bridge: true },
    { x: 212, z: -42, y: 40, bridge: true }, { x: 146, z: -50, y: 40, bridge: true }, { x: 95, z: -90, y: 40, bridge: true }, { x: 40, z: -110, y: 40, bridge: true },
    { x: 5, z: -65, y: 40, bridge: true },
  ],
  branches: [
    { from: 5.7, to: 10.3, hw: 5.2, surface: 'road', aiChance: 0.25,
      points: [{ x: 238, z: 66, y: 45.6, bridge: true }, { x: 277, z: 62, y: 44.2, bridge: true }, { x: 303, z: 34, y: 42.8, bridge: true }] },
  ],
  zones: [], gaps: [{ from: 11.81, to: 12.11 }],
  boostPads: [{ at: 1.1, lane: 0 }, { at: 11.48, lane: -0.62 }, { at: 11.48, lane: 0 }, { at: 11.48, lane: 0.62 }],
  ramps: [{ at: 11.61, lane: 0, halfWidth: 9, length: 15.5, height: 3.6 }, { at: 16.4, lane: 0, halfWidth: 4.5, length: 9, height: 2 }],
  itemRows: [
    { at: 1.7, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 5.4, lanes: [-0.6, -0.2, 0.2, 0.6] },
    { at: 9.5, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 14.1, lanes: [-0.7, -0.25, 0.25, 0.7] },
  ],
  coinRows: [
    { at: 0.45, lane: 0.5, count: 5 }, { at: 3.9, lane: -0.4, count: 5 }, { at: 7.6, lane: -0.4, count: 5 },
    { at: 10.6, lane: 0.5, count: 5 }, { at: 16, lane: 0, count: 4 }, { at: 1.8, lane: 0, count: 5, branch: 0 },
  ],
  hazards: [],
  flows: [
    { from: 0.2, to: 0.85, speed: 6 },
    { from: 12.9, to: 14, speed: 7, left: -1, right: 0 }, { from: 12.9, to: 14, speed: -6, left: 0, right: 1 },
    { from: 0.7, to: 3.4, speed: -10, branch: 0 },
  ],
  gearGates: [{ at: 11.96, period: 5, phase: 0, turn: 1 }],
  hammers: [
    { at: 3.4, lane: -0.5, halfWidth: 3.2, period: 4, phase: 0 }, { at: 4.5, lane: 0.5, halfWidth: 3.2, period: 4, phase: 0.5 },
    { at: 8.4, lane: 0, halfWidth: 3.2, period: 3.8, phase: 0.3 },
    { at: 13.6, lane: -0.5, halfWidth: 3, period: 3.6, phase: 0 },
    { at: 15.2, lane: 0, halfWidth: 3.2, period: 3.2, phase: 0 },
  ],
  theme: {
    id: 'clockwork', skyTop: '#1b2026', skyHorizon: '#4a4038', skyBottom: '#20160f', sunColor: '#ffe6bd', sunIntensity: 4.2, sunAzimuth: 310, sunElevation: 30,
    cloudiness: 0, stars: 0, aurora: 0, fogColor: '#33291f', fogNear: 110, fogFar: 900, road: '#7d8086', line: '#ffd27a', curbA: '#b8722c', curbB: '#f0d9a8',
    ground: '#6a4a30', groundAlt: '#54402e', cliff: '#4a3526', wall: '#7a5230', wallAccent: '#d9973c', exposure: 1.1, bloom: 0.75,
  },
};
