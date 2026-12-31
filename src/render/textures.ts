import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, type Texture } from 'three';
import { Rng } from '../core/Rng';
import { paintRoadPattern } from './roadPatterns';
import type { RoadPattern } from './traits';

const canvasOf = (width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('瀏覽器不支援 Canvas 2D');
  return [canvas, ctx];
};

const finish = (canvas: HTMLCanvasElement, srgb: boolean): CanvasTexture => {
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  if (srgb) texture.colorSpace = SRGBColorSpace;
  return texture;
};

/** 可無縫拼接的多層雜訊高度場。 */
export const tileableNoise = (size: number, cells: readonly number[], seed: number): Float32Array => {
  const out = new Float32Array(size * size);
  const rng = new Rng(seed);
  let amplitude = 1;
  let total = 0;
  for (const n of cells) {
    const grid = Float32Array.from({ length: n * n }, () => rng.next());
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * n;
        const gy = (y / size) * n;
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const fx = gx - x0;
        const fy = gy - y0;
        const u = fx * fx * (3 - 2 * fx);
        const v = fy * fy * (3 - 2 * fy);
        const x1 = (x0 + 1) % n;
        const y1 = (y0 + 1) % n;
        const top = grid[y0 * n + x0] * (1 - u) + grid[y0 * n + x1] * u;
        const bottom = grid[y1 * n + x0] * (1 - u) + grid[y1 * n + x1] * u;
        out[y * size + x] += (top * (1 - v) + bottom * v) * amplitude;
      }
    }
    total += amplitude;
    amplitude *= 0.6;
  }
  return out.map((v) => v / total);
};

/** RGB 為法線、A 為高度的可拼接雜訊，供路面、地形與水面共用。 */
export const createNoiseNormalTexture = (strength: number, cells: readonly number[] = [8, 16, 32, 64, 128], seed = 3): Texture => {
  const size = 256;
  return heightToNormalTexture(tileableNoise(size, cells, seed), size, strength);
};

/** 由可拼接的高度場產生法線紋理：RGB 為法線、A 為高度。 */
export const heightToNormalTexture = (height: Float32Array, size: number, strength: number): Texture => {
  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number): number => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = (dx / len) * 127 + 128;
      data[i + 1] = (dy / len) * 127 + 128;
      data[i + 2] = (1 / len) * 127 + 128;
      data[i + 3] = at(x, y) * 255;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
};

export interface RoadTextureStyle {
  readonly base: string;
  readonly line: string;
  readonly centerLine: boolean;
  /** 冰面 / 泥土使用不同的紋理細節。 */
  readonly kind: 'road' | 'dirt' | 'ice';
  readonly pattern?: RoadPattern;
}

const ROAD_SIZE = 1024;
/** 底紋雜訊以較小尺寸產生再放大，縮短載入時間；近看的顆粒由 surface.ts 提供。 */
const ROAD_NOISE_SIZE = 512;

/** 路面貼圖：u 橫跨路面寬度，v 沿行進方向每 12 公尺重複。 */
export const createRoadTexture = (style: RoadTextureStyle, emissiveOnly = false): Texture => {
  const [canvas, ctx] = canvasOf(ROAD_SIZE, ROAD_SIZE);
  ctx.fillStyle = emissiveOnly ? '#000' : style.base;
  ctx.fillRect(0, 0, ROAD_SIZE, ROAD_SIZE);
  if (!emissiveOnly) paintSurface(ctx, style);
  if (!emissiveOnly && style.kind === 'road') paintRoadPattern(ctx, ROAD_SIZE, style.pattern ?? 'asphalt');
  if (style.kind === 'dirt') return finish(canvas, true);
  ctx.fillStyle = style.line;
  ctx.globalAlpha = style.kind === 'ice' ? 0.5 : 0.92;
  ctx.fillRect(ROAD_SIZE * 0.045, 0, ROAD_SIZE * 0.014, ROAD_SIZE);
  ctx.fillRect(ROAD_SIZE * 0.941, 0, ROAD_SIZE * 0.014, ROAD_SIZE);
  if (style.centerLine) ctx.fillRect(ROAD_SIZE * 0.494, ROAD_SIZE * 0.1, ROAD_SIZE * 0.012, ROAD_SIZE * 0.42);
  return finish(canvas, true);
};

const paintSurface = (ctx: CanvasRenderingContext2D, style: RoadTextureStyle): void => {
  const size = ROAD_NOISE_SIZE;
  const [canvas, small] = canvasOf(size, size);
  small.fillStyle = style.base;
  small.fillRect(0, 0, size, size);
  const noise = tileableNoise(size, style.kind === 'road' ? [4, 128, 256, 512] : [5, 11, 40, 160], 11);
  const image = small.getImageData(0, 0, size, size);
  const contrast = style.kind === 'road' ? 34 : 95;
  for (let i = 0; i < noise.length; i++) {
    const u = (i % size) / size;
    // 車輪常走的位置略深，讓路面有使用痕跡
    const tread = style.kind === 'road' ? -9 * (Math.exp(-(((u - 0.3) / 0.09) ** 2)) + Math.exp(-(((u - 0.7) / 0.09) ** 2))) : 0;
    const delta = (noise[i] - 0.5) * contrast + tread;
    for (let c = 0; c < 3; c++) image.data[i * 4 + c] += delta;
  }
  small.putImageData(image, 0, 0);
  ctx.drawImage(canvas, 0, 0, ROAD_SIZE, ROAD_SIZE);
  if (style.kind !== 'ice') return;
  ctx.save();
  ctx.scale(ROAD_SIZE / size, ROAD_SIZE / size);
  const rng = new Rng(4);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  for (let i = 0; i < 26; i++) {
    ctx.lineWidth = rng.range(0.5, 2);
    ctx.beginPath();
    let x = rng.range(0, size);
    let y = rng.range(60, size - 60);
    ctx.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      x += rng.range(-40, 40);
      y += rng.range(-30, 30);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
};

/** 終點拱門與看板文字。 */
export const createBannerTexture = (text: string, background: string, foreground: string): Texture => {
  const [canvas, ctx] = canvasOf(1024, 160);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1024, 160);
  const cell = 20;
  for (let x = 0; x < 1024 / cell; x++) {
    for (const row of [0, 1]) {
      ctx.fillStyle = (x + row) % 2 ? '#fff' : '#15161f';
      ctx.fillRect(x * cell, row * (cell / 2), cell, cell / 2);
      ctx.fillRect(x * cell, 160 - cell + row * (cell / 2), cell, cell / 2);
    }
  }
  ctx.fillStyle = foreground;
  ctx.font = '900 86px "Avenir Next", "PingFang TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 512, 84);
  return finish(canvas, true);
};

/** 直式霓虹招牌的內容：店名或圖示，由左到右排成一張圖。 */
const SIGN_LABELS = ['拉麵', '電玩', '星塵', '咖啡', '唱片', '酒場', '24H', '★☾★'] as const;
export const SIGN_COUNT = SIGN_LABELS.length;

/** 紅色通道是燈管本身，綠色通道是燈管周圍的光暈；顏色由著色器決定。 */
export const createSignAtlas = (): Texture => {
  const [cell, height] = [128, 426];
  const [canvas, ctx] = canvasOf(cell * SIGN_COUNT, height);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.globalCompositeOperation = 'lighter';
  SIGN_LABELS.forEach((label, i) => {
    const letters = [...label];
    const size = letters.length > 2 ? 92 : 100;
    const gap = letters.length > 2 ? 112 : 150;
    ctx.font = `900 ${size}px "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
    letters.forEach((letter, n) => {
      const y = height / 2 + (n - (letters.length - 1) / 2) * gap;
      ctx.fillStyle = '#0f0';
      ctx.filter = 'blur(9px)';
      ctx.fillText(letter, cell * (i + 0.5), y);
      ctx.filter = 'none';
      ctx.fillStyle = '#f00';
      ctx.fillText(letter, cell * (i + 0.5), y);
    });
  });
  return finish(canvas, false);
};

export const createChevronTexture = (background: string, foreground: string): Texture => {
  const [canvas, ctx] = canvasOf(256, 128);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = foreground;
  ctx.lineWidth = 22;
  ctx.lineJoin = 'miter';
  for (const x of [40, 120, 200]) {
    ctx.beginPath();
    ctx.moveTo(x - 22, 18);
    ctx.lineTo(x + 26, 64);
    ctx.lineTo(x - 22, 110);
    ctx.stroke();
  }
  return finish(canvas, true);
};
