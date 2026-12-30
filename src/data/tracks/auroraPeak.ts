import type { TrackDef } from '../types';

/** 技術賽道：髮夾彎連續下坡加冰面，獎勵提早甩尾的玩家。 */
export const AURORA_PEAK: TrackDef = {
  id: 'aurora-peak', name: '極光雪峰', tagline: '極光之下的結冰髮夾彎', stars: 3,
  revision: 2, laps: 3, scale: 1.16, hw: 8.5, shoulder: 4.5, bank: 5,
  points: [
    { x: 0, z: 0, y: 6 }, { x: 0, z: 75, y: 6 }, { x: -20, z: 140, y: 9 }, { x: -75, z: 168, y: 14 },
    { x: -128, z: 132, y: 19 }, { x: -112, z: 74, y: 23 }, { x: -150, z: 28, y: 27 }, { x: -210, z: 46, y: 31, hw: 10 },
    { x: -254, z: 0, y: 32, hw: 10 }, { x: -236, z: -62, y: 28 }, { x: -176, z: -78, y: 23 }, { x: -122, z: -52, y: 18, hw: 9.5 },
    { x: -72, z: -82, y: 14, hw: 10.5 }, { x: -108, z: -142, y: 10, hw: 10 }, { x: -72, z: -190, y: 7 }, { x: -8, z: -168, y: 6 },
    { x: 12, z: -88, y: 6 },
  ],
  branches: [
    { from: 1.47, to: 5.04, hw: 5, surface: 'ice', aiChance: 0.25,
      points: [{ x: -31, z: 132, y: 10.2 }, { x: -78, z: 142, y: 13.5 }, { x: -105, z: 120, y: 16.7 }, { x: -110, z: 93, y: 19.9 }] },
  ],
  zones: [{ from: 6.4, to: 8.3, surface: 'ice' }, { from: 14.1, to: 15.4, surface: 'ice' }],
  gaps: [],
  boostPads: [{ at: 0.8, lane: 0.4 }, { at: 3.5, lane: -0.4 }, { at: 9.5, lane: 0 }, { at: 15.8, lane: 0 }],
  ramps: [{ at: 10.2, lane: 0, halfWidth: 5, length: 9, height: 2.1 }],
  itemRows: [
    { at: 1.3, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 5.5, lanes: [-0.7, -0.25, 0.25, 0.7] },
    { at: 9.1, lanes: [-0.7, -0.25, 0.25, 0.7] }, { at: 13.5, lanes: [-0.7, -0.25, 0.25, 0.7] },
  ],
  coinRows: [
    { at: 0.4, lane: -0.4, count: 5 }, { at: 2.6, lane: 0.5, count: 5 }, { at: 7.5, lane: 0.6, count: 5 },
    { at: 10.34, lane: 0, count: 5 }, { at: 12.6, lane: -0.5, count: 4 }, { at: 2, lane: 0, count: 4, branch: 0 },
  ],
  hazards: [{ at: 4.5, span: 0.75, period: 5, phase: 0.2 }, { at: 16.3, span: 0.8, period: 5.5, phase: 0.6 }],
  theme: {
    id: 'aurora', skyTop: '#0a1238', skyHorizon: '#5a74b8', skyBottom: '#2c3f78', sunColor: '#c3d6ff', sunIntensity: 2.6,
    sunAzimuth: 130, sunElevation: 34, ambient: 1.0, cloudiness: 0.15, stars: 1, aurora: 1,
    fogColor: '#4d64a4', fogNear: 140, fogFar: 820,
    road: '#59637c', line: '#e8f6ff', curbA: '#3f8cff', curbB: '#f4faff', ground: '#e9f1ff', groundAlt: '#c4d5f5',
    cliff: '#66749a', wall: '#dbe9ff', wallAccent: '#58e0ff', exposure: 1.1, bloom: 0.8,
  },
};
