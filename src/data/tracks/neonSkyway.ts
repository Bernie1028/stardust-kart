import type { TrackDef } from '../types';

/** 終盤賽道：起跑後的 360 度翻滾跑道、高空無護欄路段與斷橋飛躍，錯誤會直接掉落。 */
export const NEON_SKYWAY: TrackDef = {
  id: 'neon-skyway', name: '霓虹天際', tagline: '翻滾跑道與斷橋飛躍', stars: 4,
  revision: 2, laps: 3, scale: 1.2, hw: 8.5, shoulder: 1.6, bank: 7,
  points: [
    { x: 0, z: 0, y: 40, bridge: true }, { x: 0, z: 90, y: 40, bridge: true }, { x: 32, z: 160, y: 44, bridge: true },
    { x: 100, z: 184, y: 50, bridge: true }, { x: 150, z: 140, y: 54, bridge: true }, { x: 132, z: 78, y: 56, right: 'open', bridge: true },
    { x: 176, z: 26, y: 56, left: 'open', bridge: true }, { x: 246, z: 46, y: 52, bridge: true }, { x: 304, z: 6, y: 47, bridge: true },
    { x: 288, z: -66, y: 44, bridge: true }, { x: 222, z: -84, y: 43, bridge: true }, { x: 158, z: -80, y: 43, left: 'open', right: 'open', bridge: true },
    { x: 104, z: -112, y: 41, bridge: true }, { x: 44, z: -132, y: 40, bridge: true }, { x: 4, z: -88, y: 40, bridge: true },
  ],
  branches: [
    { from: 9, to: 13.03, hw: 5.4, surface: 'road', aiChance: 0.3,
      points: [{ x: 263, z: -89, y: 43.2, bridge: true }, { x: 223, z: -115, y: 42.4, bridge: true }, { x: 150, z: -134, y: 41.6, bridge: true },
        { x: 108, z: -142, y: 40.8, bridge: true }] },
  ],
  zones: [],
  gaps: [{ from: 10.62, to: 10.88 }],
  boostPads: [{ at: 1.2, lane: 0.4 }, { at: 4.6, lane: -0.3 }, { at: 7.4, lane: 0.3 }, { at: 10.12, lane: 0 },
    { at: 1.7, lane: 0, branch: 0 }, { at: 2.6, lane: 0, branch: 0 }, { at: 3.6, lane: 0, branch: 0 }],
  ramps: [{ at: 10.42, lane: 0, halfWidth: 8.5, length: 12, height: 2.6 }],
  itemRows: [
    { at: 1.7, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 5.5, lanes: [-0.6, -0.2, 0.2, 0.6] },
    { at: 8.2, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 12.8, lanes: [-0.7, -0.25, 0.25, 0.7] },
  ],
  coinRows: [
    { at: 0.5, lane: 0, count: 5 }, { at: 2.7, lane: 0.5, count: 5 }, { at: 6.6, lane: -0.4, count: 5 },
    { at: 10.66, lane: 0, count: 4 }, { at: 13.5, lane: 0.5, count: 4 }, { at: 2.15, lane: 0, count: 4, branch: 0 },
  ],
  hazards: [{ at: 3.5, span: 0.7, period: 4.5, phase: 0 }, { at: 7.8, span: 0.7, period: 5, phase: 0.5 }],
  roll: { from: 0.42, to: 1.98 },
  theme: {
    id: 'neon', skyTop: '#070318', skyHorizon: '#66309a', skyBottom: '#1a0a38', sunColor: '#dcd2ff', sunIntensity: 2.9,
    sunAzimuth: 40, sunElevation: 48, cloudiness: 0.2, stars: 0.8, aurora: 0,
    fogColor: '#2e1258', fogNear: 120, fogFar: 900,
    road: '#625f8a', line: '#5cf2ff', curbA: '#ff2fa8', curbB: '#33e6ff', ground: '#1c1836', groundAlt: '#2a2150',
    cliff: '#231c44', wall: '#2f2a55', wallAccent: '#ff3fb4', exposure: 1.1, bloom: 1.1,
  },
};
