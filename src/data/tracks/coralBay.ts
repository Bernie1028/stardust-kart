import type { TrackDef } from '../types';

/** 入門賽道：寬路面、連續大彎，叢林捷徑教玩家「省加速道具抄近路」。 */
export const CORAL_BAY: TrackDef = {
  id: 'coral-bay', name: '珊瑚海灣', tagline: '海風、椰影與一條叢林捷徑', stars: 1,
  revision: 2, laps: 3, scale: 1.22, hw: 9, shoulder: 5, bank: 5,
  points: [
    { x: 0, z: 0, y: 3 }, { x: 0, z: 70, y: 3 }, { x: 10, z: 140, y: 4 }, { x: 50, z: 190, y: 6 },
    { x: 110, z: 200, y: 9 }, { x: 160, z: 170, y: 12, hw: 10 }, { x: 175, z: 115, y: 13 }, { x: 150, z: 65, y: 10 },
    { x: 165, z: 10, y: 6 }, { x: 215, z: -20, y: 4.5, bridge: true }, { x: 228, z: -80, y: 4, bridge: true }, { x: 180, z: -125, y: 3.5 },
    { x: 120, z: -120, y: 3 }, { x: 78, z: -84, y: 3, hw: 10 }, { x: 36, z: -108, y: 3, hw: 10 }, { x: 4, z: -70, y: 3 },
  ],
  branches: [
    { from: 2.26, to: 6.88, hw: 5.2, surface: 'dirt', aiChance: 0.25,
      points: [{ x: 33, z: 167, y: 5.5 }, { x: 57, z: 172, y: 6.5 }, { x: 114, z: 173, y: 7.5 },
        { x: 143, z: 149, y: 8.4 }, { x: 155, z: 85, y: 9.4 }] },
  ],
  zones: [], gaps: [],
  boostPads: [{ at: 1.5, lane: 0.5 }, { at: 5.6, lane: -0.45 }, { at: 9.4, lane: 0 }, { at: 3.4, lane: 0, branch: 0 }],
  ramps: [{ at: 11.6, lane: 0.42, halfWidth: 3.6, length: 9, height: 2 }],
  itemRows: [
    { at: 1.9, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 6.5, lanes: [-0.7, -0.25, 0.25, 0.7] },
    { at: 10.5, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 14.6, lanes: [-0.7, -0.25, 0.25, 0.7] },
  ],
  coinRows: [
    { at: 0.6, lane: -0.5, count: 5 }, { at: 3.6, lane: 0.5, count: 5 }, { at: 7.6, lane: -0.4, count: 5 },
    { at: 11.75, lane: 0.42, count: 4 }, { at: 13.2, lane: 0.6, count: 4 }, { at: 2.3, lane: 0, count: 4, branch: 0 },
  ],
  hazards: [{ at: 12.5, span: 0.75, period: 6, phase: 0 }],
  theme: {
    id: 'coral', skyTop: '#1673d8', skyHorizon: '#a9e2f7', skyBottom: '#4fb9d9', sunColor: '#fff0d0', sunIntensity: 3.6,
    sunAzimuth: 215, sunElevation: 46, ambient: 0.75, cloudiness: 0.5, stars: 0, aurora: 0,
    fogColor: '#b5e3f2', fogNear: 220, fogFar: 1100,
    road: '#5d6470', line: '#ffffff', curbA: '#ff5a4d', curbB: '#fff7ec', ground: '#f0d9a2', groundAlt: '#5fb54a',
    cliff: '#c49a6c', wall: '#fff6e4', wallAccent: '#17b3c1', exposure: 1.0, bloom: 0.5,
  },
};
