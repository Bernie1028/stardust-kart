import type { TrackDef } from '../../types';

/** 草稿：深海遺跡。由海脊順流俯衝近 60 公尺進入海溝，閃過長隧道裡升降的石柱後沿岩壁爬回；捷徑較短，但要逆流而上。 */
export const SUNKEN_TEMPLE: TrackDef = {
  id: 'sunken-temple', name: '沉沒神殿', tagline: '順流加速，逆流抄近路', stars: 3,
  revision: 1, laps: 3, scale: 1.05, hw: 9, shoulder: 4, bank: 5,
  points: [
    { x: 0, z: 0, y: 60 }, { x: 0, z: 80, y: 60 }, { x: -25, z: 145, y: 56 }, { x: -80, z: 160, y: 44 },
    { x: -118, z: 115, y: 26 }, { x: -112, z: 45, y: 10 }, { x: -135, z: -15, y: 4 }, { x: -190, z: -25, y: 5 },
    { x: -228, z: 20, y: 17 }, { x: -235, z: 90, y: 23.2 }, { x: -275, z: 140, y: 31 }, { x: -325, z: 115, y: 38 },
    { x: -338, z: 45, y: 44 }, { x: -325, z: -40, y: 54 }, { x: -285, z: -110, y: 58 }, { x: -205, z: -140, y: 60 },
    { x: -110, z: -140, y: 60 }, { x: -30, z: -110, y: 60 },
  ],
  branches: [
    { from: 8.2, to: 12.3, hw: 5.4, surface: 'road', aiChance: 0.25,
      points: [{ x: -239, z: 62, y: 19.2 }, { x: -263, z: 92, y: 26.6 }, { x: -301, z: 90, y: 34 }, { x: -326, z: 58, y: 43.5 }] },
  ],
  zones: [], gaps: [],
  boostPads: [{ at: 0.9, lane: 0.4 }, { at: 12.8, lane: -0.3 }],
  ramps: [{ at: 16.3, lane: 0.4, halfWidth: 3.6, length: 9, height: 2 }],
  itemRows: [
    { at: 1.5, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 7.2, lanes: [-0.7, -0.25, 0.25, 0.7] },
    { at: 12.9, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 16.1, lanes: [-0.7, -0.25, 0.25, 0.7] },
  ],
  coinRows: [
    { at: 0.5, lane: 0, count: 5 }, { at: 4.4, lane: -0.4, count: 5 }, { at: 9.4, lane: 0.5, count: 5 },
    { at: 14.4, lane: -0.5, count: 5 }, { at: 17.2, lane: 0.4, count: 4 }, { at: 2, lane: 0, count: 5, branch: 0 },
  ],
  hazards: [{ at: 10.5, span: 0.7, period: 5.5, phase: 0.2 }],
  flows: [
    { from: 3.2, to: 5.7, speed: 7 },
    { from: 5.9, to: 7, speed: 8, left: -1, right: 0 }, { from: 5.9, to: 7, speed: -5, left: 0, right: 1 },
    { from: 13.4, to: 15.6, speed: 7, left: -1, right: 0 }, { from: 13.4, to: 15.6, speed: -6, left: 0, right: 1 },
    { from: 0.6, to: 4.5, speed: -11, branch: 0 },
  ],
  // 隧道拱頂升降的石柱，左右交錯
  hammers: [
    { at: 4.75, lane: 0.5, halfWidth: 3, period: 4.2, phase: 0 }, { at: 5.5, lane: -0.5, halfWidth: 3, period: 4.2, phase: 0.45 },
    { at: 6.45, lane: 0.5, halfWidth: 3, period: 3.8, phase: 0.2 },
  ],
  theme: {
    id: 'abyss', skyTop: '#2b93a6', skyHorizon: '#0d4a5e', skyBottom: '#062a38', sunColor: '#c4fbf3', sunIntensity: 3.4, sunAzimuth: 215, sunElevation: 60,
    cloudiness: 0, stars: 0, aurora: 0, fogColor: '#0d4a5e', fogNear: 22, fogFar: 270, road: '#8b9c97', line: '#c8fff0', curbA: '#2aa79b', curbB: '#d3ebe2',
    ground: '#93a08a', groundAlt: '#6c8a80', cliff: '#456468', wall: '#7c908b', wallAccent: '#4df0d8', exposure: 1.12, bloom: 0.85,
  },
};
