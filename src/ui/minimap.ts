import type { Ribbon } from '../sim/track/Ribbon';
import type { Track } from '../sim/track/Track';

/** 賽道俯視投影：世界座標轉換成畫布座標，選單預覽與 HUD 小地圖共用。 */
export class MapProjection {
  private readonly scale: number;
  private readonly offsetX: number;
  private readonly offsetY: number;

  constructor(track: Track, private readonly size: number, padding: number) {
    const { px, pz } = track.main;
    const xs = track.ribbons.flatMap((r) => [Math.min(...r.px), Math.max(...r.px)]);
    const zs = track.ribbons.flatMap((r) => [Math.min(...r.pz), Math.max(...r.pz)]);
    const minX = Math.min(...xs, px[0]);
    const maxX = Math.max(...xs, px[0]);
    const minZ = Math.min(...zs, pz[0]);
    const maxZ = Math.max(...zs, pz[0]);
    this.scale = (size - padding * 2) / Math.max(maxX - minX, maxZ - minZ);
    this.offsetX = size / 2 + ((minX + maxX) / 2) * this.scale;
    this.offsetY = size / 2 + ((minZ + maxZ) / 2) * this.scale;
  }

  /** 起跑方向朝上，因此兩軸皆反向。 */
  x(worldX: number): number {
    return this.offsetX - worldX * this.scale;
  }

  y(worldZ: number): number {
    return this.offsetY - worldZ * this.scale;
  }

  trace(ctx: CanvasRenderingContext2D, ribbon: Ribbon): void {
    ctx.beginPath();
    for (let i = 0; i < ribbon.count; i++) ctx.lineTo(this.x(ribbon.px[i]), this.y(ribbon.pz[i]));
    if (ribbon.closed) ctx.closePath();
  }

  get resolution(): number {
    return this.size;
  }
}

export const drawTrackMap = (canvas: HTMLCanvasElement, track: Track, size: number, thickness: number, color: string, outline: string): MapProjection => {
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('瀏覽器不支援 Canvas 2D');
  const projection = new MapProjection(track, size, thickness * 2);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const passes: [string, number][] = [[outline, thickness * 1.75], [color, thickness]];
  for (const [style, width] of passes) {
    ctx.strokeStyle = style;
    for (const ribbon of [...track.ribbons].reverse()) {
      ctx.lineWidth = ribbon === track.main ? width : width * 0.55;
      ctx.globalAlpha = ribbon === track.main ? 1 : 0.75;
      projection.trace(ctx, ribbon);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffd23e';
  ctx.fillRect(projection.x(track.main.px[0]) - thickness, projection.y(track.main.pz[0]) - thickness * 0.3, thickness * 2, thickness * 0.6);
  return projection;
};
