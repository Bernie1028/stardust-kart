import type { TrackDef } from '../../types';

/** 草稿：寬路面的丘陵賽道。連續小丘讓玩家抓節奏，一段路接連做好幾次特技。 */
export const WINDMILL_ORCHARD: TrackDef = {
  id: 'windmill-orchard', name: '風車果園', tagline: '連續小丘，接連特技', stars: 2,
  revision: 1, laps: 3, scale: 1.2, hw: 9.5, shoulder: 5, bank: 5,
  points: [
    { x: 0, z: 0, y: 3 }, { x: 0, z: 80, y: 3 }, { x: 22, z: 150, y: 6 }, { x: 78, z: 188, y: 10 },
    { x: 145, z: 172, y: 13 }, { x: 178, z: 112, y: 10 }, { x: 160, z: 52, y: 7 }, { x: 196, z: 2, y: 9 },
    { x: 256, z: -22, y: 12 }, { x: 284, z: -76, y: 10 }, { x: 250, z: -126, y: 7 }, { x: 180, z: -136, y: 6 },
    { x: 110, z: -136, y: 6 }, { x: 44, z: -128, y: 5 }, { x: 4, z: -80, y: 3 },
  ],
  branches: [
    { from: 2.3, to: 6.6, hw: 5.2, surface: 'dirt', aiChance: 0.25,
      points: [{ x: 80, z: 162, y: 8 }, { x: 114, z: 134, y: 9 }, { x: 130, z: 92, y: 8.8 }, { x: 146, z: 52, y: 7.6 }] },
  ],
  zones: [], gaps: [],
  boostPads: [{ at: 0.9, lane: 0.4 }, { at: 7.6, lane: -0.4 }, { at: 10.35, lane: 0 },
    { at: 1.4, lane: 0, branch: 0 }, { at: 2.4, lane: 0, branch: 0 }],
  ramps: [
    { at: 0.35, lane: -0.5, halfWidth: 3.4, length: 9, height: 1.7 },
    { at: 10.75, lane: 0, halfWidth: 9.5, length: 9, height: 1.7 }, { at: 11.4, lane: 0, halfWidth: 9.5, length: 9, height: 1.7 },
    { at: 12.05, lane: 0, halfWidth: 9.5, length: 9, height: 1.7 },
  ],
  itemRows: [
    { at: 1.6, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 5.4, lanes: [-0.7, -0.25, 0.25, 0.7] },
    { at: 8.8, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 13.4, lanes: [-0.7, -0.25, 0.25, 0.7] },
  ],
  coinRows: [
    { at: 0.4, lane: -0.5, count: 4 }, { at: 3.6, lane: 0.5, count: 5 }, { at: 7.1, lane: -0.4, count: 5 },
    { at: 10.85, lane: 0, count: 5 }, { at: 11.5, lane: 0, count: 5 }, { at: 12.15, lane: 0, count: 5 }, { at: 1.6, lane: 0, count: 4, branch: 0 },
  ],
  hazards: [{ at: 4.5, span: 0.7, period: 6, phase: 0 }],
  crossings: [{ at: 3.5, period: 36 }, { at: 9.4, period: 40 }],
  // 彎道內側的草地（貪心切彎會撞上），以及泥土捷徑
  burrows: [
    { from: 1.72, to: 2.05, period: 10, side: -1 }, { from: 4.4, to: 4.9, period: 11, side: -1 }, { from: 6.75, to: 6.95, period: 12, side: 1 },
    { from: 9.9, to: 10.4, period: 10, side: -1 }, { from: 13.6, to: 14.2, period: 11, side: -1 },
    { from: 1.95, to: 2.25, period: 9, branch: 0 }, { from: 2.9, to: 3.4, period: 10, branch: 0 },
  ],
  theme: {
    id: 'meadow', skyTop: '#6fa6e0', skyHorizon: '#ffe3d6', skyBottom: '#cfe3c0', sunColor: '#fff0d6', sunIntensity: 3.5, sunAzimuth: 250, sunElevation: 32,
    cloudiness: 0.42, stars: 0, aurora: 0, fogColor: '#f1e3e4', fogNear: 130, fogFar: 880, road: '#cba58a', line: '#fffaf0', curbA: '#ee8db0', curbB: '#fffaf2',
    ground: '#7fb655', groundAlt: '#a9cf6c', cliff: '#93a765', wall: '#f6f1e6', wallAccent: '#ff9ec2', exposure: 0.98, bloom: 0.5,
  },
};
