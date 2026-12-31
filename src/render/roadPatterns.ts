import { Rng } from '../core/Rng';
import type { RoadPattern } from './traits';

type Context = CanvasRenderingContext2D;
type Painter = (ctx: Context, size: number, rng: Rng) => void;

/** 以黑白半透明疊色改變明暗，保留底色與雜訊。 */
const shade = (amount: number): string => (amount < 0 ? `rgba(0,0,0,${-amount})` : `rgba(255,255,255,${amount})`);

/** 帶受光邊與陰影邊的方塊，看起來有厚度。 */
const block = (ctx: Context, x: number, y: number, w: number, h: number, tone: number, bevel: number): void => {
  ctx.fillStyle = shade(tone);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = shade(0.16);
  ctx.fillRect(x, y, w, bevel);
  ctx.fillRect(x, y, bevel, h);
  ctx.fillStyle = shade(-0.2);
  ctx.fillRect(x, y + h - bevel, w, bevel);
  ctx.fillRect(x + w - bevel, y, bevel, h);
};

const brick: Painter = (ctx, size, rng) => {
  const [columns, rows, joint] = [18, 24, 4];
  const [w, h] = [size / columns, size / rows];
  ctx.fillStyle = shade(-0.3);
  ctx.fillRect(0, 0, size, size);
  for (let row = 0; row < rows; row++) {
    for (let column = -1; column < columns; column++) {
      const x = (column + (row % 2) * 0.5) * w + joint / 2;
      const y = row * h + joint / 2;
      ctx.fillStyle = `hsl(${rng.range(12, 30)} ${rng.range(26, 44)}% ${rng.range(56, 72)}%)`;
      ctx.fillRect(x, y, w - joint, h - joint);
      block(ctx, x, y, w - joint, h - joint, rng.range(-0.1, 0.08), 2);
    }
  }
};

/** 不規則石板：格點隨機偏移後連成四邊形，上下相接處共用同一組格點。 */
const slab: Painter = (ctx, size, rng) => {
  const [columns, rows] = [9, 7];
  const corners = Array.from({ length: rows }, () => Array.from({ length: columns + 1 }, () => [rng.range(-0.24, 0.24), rng.range(-0.24, 0.24)]));
  const corner = (c: number, r: number): [number, number] => {
    const [dx, dy] = corners[r % rows][c];
    return [((c + dx) * size) / columns, ((r + dy) * size) / rows];
  };
  ctx.fillStyle = 'rgba(14,34,32,0.62)';
  ctx.fillRect(0, 0, size, size);
  const paint = (points: readonly [number, number][], offset: number): void => {
    const cx = points.reduce((sum, p) => sum + p[0], 0) / 4;
    const cy = points.reduce((sum, p) => sum + p[1], 0) / 4;
    ctx.beginPath();
    points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](cx + (x - cx) * 0.93, cy + (y - cy) * 0.93 + offset));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  ctx.lineWidth = 3;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const points = [corner(c, r), corner(c + 1, r), corner(c + 1, r + 1), corner(c, r + 1)] as const;
      ctx.fillStyle = `hsl(${rng.range(150, 188)} ${rng.range(7, 17)}% ${rng.range(43, 62)}%)`;
      ctx.strokeStyle = shade(0.13);
      paint(points, 0);
      if (r === 0) paint(points, size);
      if (r === rows - 1) paint(points, -size);
    }
  }
};

const rivets = (ctx: Context, x: number, y: number, w: number, h: number, count: number): void => {
  for (let i = 0; i < count; i++) {
    for (const [px, py] of [[x + ((i + 0.5) * w) / count, y + 11], [x + ((i + 0.5) * w) / count, y + h - 11], [x + 11, y + ((i + 0.5) * h) / count], [x + w - 11, y + ((i + 0.5) * h) / count]]) {
      ctx.fillStyle = shade(-0.38);
      ctx.beginPath();
      ctx.arc(px + 1, py + 2, 5.5, 0, 7);
      ctx.fill();
      ctx.fillStyle = shade(0.34);
      ctx.beginPath();
      ctx.arc(px - 1, py - 1, 3.6, 0, 7);
      ctx.fill();
    }
  }
};

/** 鉚釘鋼板：板面有防滑菱紋與拖行刮痕。 */
const plate: Painter = (ctx, size, rng) => {
  const [columns, rows] = [4, 3];
  const [w, h] = [size / columns, size / rows];
  ctx.lineCap = 'round';
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const [x, y] = [column * w, row * h];
      block(ctx, x, y, w, h, rng.range(-0.16, 0.06), 4);
      if ((row + column) % 2) {
        ctx.lineWidth = 3;
        for (let i = 1; i < 9; i++) for (let k = 1; k < 11; k++) {
          const [cx, cy] = [x + (i * w) / 9, y + (k * h) / 11];
          const lean = (i + k) % 2 ? 1 : -1;
          ctx.strokeStyle = shade(0.2);
          ctx.beginPath();
          ctx.moveTo(cx - 6, cy - 6 * lean);
          ctx.lineTo(cx + 6, cy + 6 * lean);
          ctx.stroke();
        }
      }
      rivets(ctx, x, y, w, h, 7);
    }
  }
  for (let i = 0; i < 70; i++) {
    ctx.strokeStyle = shade(rng.range(-0.12, 0.13));
    ctx.lineWidth = rng.range(0.6, 2);
    const [x, y] = [rng.range(0, size), rng.range(0, size)];
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(-14, 14), y + rng.range(30, 170));
    ctx.stroke();
  }
};

/** 太空站面板：大片白板、細縫、檢修孔與導引標記。 */
const panel: Painter = (ctx, size, rng) => {
  const columns = [0, 0.14, 0.38, 0.62, 0.86, 1];
  const rows = [[0, 0.5, 1], [0, 0.25, 0.75, 1]];
  for (let c = 0; c < columns.length - 1; c++) {
    const cuts = rows[c % 2];
    for (let r = 0; r < cuts.length - 1; r++) {
      const [x, y] = [columns[c] * size, cuts[r] * size];
      const [w, h] = [(columns[c + 1] - columns[c]) * size, (cuts[r + 1] - cuts[r]) * size];
      block(ctx, x, y, w, h, rng.range(-0.1, 0.05), 2);
      ctx.strokeStyle = 'rgba(24,32,48,0.6)';
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, w, h);
      if (rng.chance(0.45)) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(40,52,74,0.4)';
        ctx.strokeRect(x + w * 0.3, y + h * 0.35, w * 0.4, h * 0.2);
      }
    }
  }
  ctx.fillStyle = 'rgba(30,40,60,0.55)';
  for (const u of [0.14, 0.86]) for (let i = 0; i < 8; i++) ctx.fillRect(size * u - 9, ((i + 0.25) * size) / 8, 18, size / 26);
};

const PAINTERS: Readonly<Record<Exclude<RoadPattern, 'asphalt'>, Painter>> = { brick, slab, plate, panel };

/** 在底色上畫出主題專屬的鋪面。貼圖橫跨路面寬度，沿行進方向每 12 公尺重複。 */
export const paintRoadPattern = (ctx: Context, size: number, pattern: RoadPattern): void => {
  if (pattern === 'asphalt') return;
  ctx.save();
  PAINTERS[pattern](ctx, size, new Rng(31));
  ctx.restore();
};
