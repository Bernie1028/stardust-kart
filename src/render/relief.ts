import type { Texture } from 'three';
import { Rng } from '../core/Rng';
import { heightToNormalTexture, tileableNoise } from './textures';

/** 每種表面特有的起伏。 */
export type ReliefKind = 'grain' | 'fur' | 'weave' | 'pebble' | 'rock' | 'fibre';

export const RELIEF_SIZE = 256;

type HeightField = Float32Array;

const wrap = (v: number): number => ((v % RELIEF_SIZE) + RELIEF_SIZE) % RELIEF_SIZE;

const fromFunction = (at: (x: number, y: number, i: number) => number): HeightField =>
  Float32Array.from({ length: RELIEF_SIZE * RELIEF_SIZE }, (_, i) => at(i % RELIEF_SIZE, Math.floor(i / RELIEF_SIZE), i));

/** 毛流：大量由根部到尖端漸細的短毛，沿 v 方向垂下並略為成束。 */
const fur = (): HeightField => {
  const rng = new Rng(31);
  const clump = tileableNoise(RELIEF_SIZE, [6, 12], 32);
  const height = new Float32Array(RELIEF_SIZE * RELIEF_SIZE);
  const strands = 5200;
  for (let s = 0; s < strands; s++) {
    let x = rng.range(0, RELIEF_SIZE);
    const y = rng.range(0, RELIEF_SIZE);
    const length = rng.range(16, 34);
    const top = 0.35 + (s / strands) * 0.65;
    const lean = (clump[Math.floor(wrap(y)) * RELIEF_SIZE + Math.floor(wrap(x))] - 0.5) * 1.6 + rng.range(-0.12, 0.12);
    for (let step = 0; step < length; step++) {
      const t = step / length;
      x += lean * (0.4 + t);
      const ridge = top * (1 - t * 0.55) * Math.min(1, step / 4);
      const row = Math.floor(wrap(y - step)) * RELIEF_SIZE;
      for (const [offset, share] of [[-1, 0.72], [0, 1], [1, 0.72]] as const) {
        const i = row + Math.floor(wrap(x + offset));
        height[i] = Math.max(height[i], ridge * share);
      }
    }
  }
  return height;
};

/** 布料：經緯線交錯壓線。 */
const weave = (): HeightField => {
  const threads = 16;
  const cell = RELIEF_SIZE / threads;
  const fuzz = tileableNoise(RELIEF_SIZE, [64, 128], 41);
  return fromFunction((x, y, i) => {
    const over = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0;
    const across = ((over ? x : y) % cell) / cell;
    const along = ((over ? y : x) % cell) / cell;
    return Math.sin(across * Math.PI) ** 0.7 * (0.55 + 0.45 * Math.sin(along * Math.PI)) * 0.85 + fuzz[i] * 0.15;
  });
};

/** 每個像素到最近與次近特徵點的距離，單位為格。 */
const cellular = (cells: number, seed: number): { readonly near: HeightField; readonly edge: HeightField } => {
  const rng = new Rng(seed);
  const points = Array.from({ length: cells * cells }, () => [rng.range(0.1, 0.9), rng.range(0.1, 0.9)] as const);
  const near = new Float32Array(RELIEF_SIZE * RELIEF_SIZE);
  const edge = new Float32Array(near.length);
  const scale = cells / RELIEF_SIZE;
  for (let i = 0; i < near.length; i++) {
    const gx = (i % RELIEF_SIZE) * scale;
    const gy = Math.floor(i / RELIEF_SIZE) * scale;
    let first = Infinity;
    let second = Infinity;
    for (let k = 0; k < 9; k++) {
      const cx = Math.floor(gx) + (k % 3) - 1;
      const cy = Math.floor(gy) + Math.floor(k / 3) - 1;
      const [px, py] = points[((cy + cells) % cells) * cells + ((cx + cells) % cells)];
      const d = Math.hypot(cx + px - gx, cy + py - gy);
      second = Math.min(second, Math.max(first, d));
      first = Math.min(first, d);
    }
    near[i] = first;
    edge[i] = second - first;
  }
  return { near, edge };
};

/** 皮革與橡膠：緊密排列的小圓粒。 */
const pebble = (): HeightField => {
  const { edge } = cellular(26, 51);
  return edge.map((v) => Math.min(1, v * 2.2) ** 0.6);
};

/** 岩石：大塊碎裂面、裂縫與表面粗粒。 */
const rock = (): HeightField => {
  const large = cellular(5, 61);
  const small = cellular(13, 62);
  const rough = tileableNoise(RELIEF_SIZE, [8, 16, 32, 64, 128], 63);
  return rough.map((v, i) => {
    // 裂縫只在粗糙度較低處出現，斷續不成網格
    const broken = Math.min(1, Math.max(0, (0.52 - v) * 6));
    return v * 0.72 + Math.min(1, large.edge[i] * 4) * 0.14 * broken + Math.min(1, small.edge[i] * 4) * 0.05 * broken + (1 - Math.min(1, large.near[i])) * 0.14;
  });
};

const FIBRE_STEPS = 14;

/** 樹皮、木紋與葉脈：沿 v 方向拉長的纖維。 */
const fibre = (): HeightField => {
  const noise = tileableNoise(RELIEF_SIZE, [32, 64, 128], 71);
  const wobble = tileableNoise(RELIEF_SIZE, [4, 8], 72);
  return fromFunction((x, y, i) => {
    const column = Math.floor(wrap(x + (wobble[i] - 0.5) * 26));
    let sum = 0;
    for (let k = 0; k < FIBRE_STEPS; k++) sum += noise[wrap(y + k * 3) * RELIEF_SIZE + column];
    return sum / FIBRE_STEPS;
  });
};

const HEIGHTS: Readonly<Record<ReliefKind, { readonly strength: number; readonly create: () => HeightField }>> = {
  grain: { strength: 4, create: () => tileableNoise(RELIEF_SIZE, [16, 32, 64, 128], 17) },
  fur: { strength: 1.5, create: fur },
  weave: { strength: 2.2, create: weave },
  pebble: { strength: 1.6, create: pebble },
  rock: { strength: 5, create: rock },
  fibre: { strength: 4, create: fibre },
};

/** 把高度拉伸到 0–1 並以 0.5 為平均，明暗調變才不會改變材質整體亮度。 */
const normalize = (height: HeightField): HeightField => {
  const mean = height.reduce((sum, v) => sum + v, 0) / height.length;
  const reach = height.reduce((most, v) => Math.max(most, Math.abs(v - mean)), 0) || 1;
  return height.map((v) => 0.5 + ((v - mean) / reach) * 0.5);
};

export const createRelief = (kind: ReliefKind): HeightField => normalize(HEIGHTS[kind].create());

const cache = new Map<ReliefKind, { value: Texture }>();

/** 同一種起伏的所有材質共用一張法線紋理；首次使用時產生，整個遊戲期間保留。 */
export const reliefTexture = (kind: ReliefKind): { value: Texture } => {
  const existing = cache.get(kind);
  if (existing) return existing;
  const created = { value: heightToNormalTexture(createRelief(kind), RELIEF_SIZE, HEIGHTS[kind].strength) };
  cache.set(kind, created);
  return created;
};
