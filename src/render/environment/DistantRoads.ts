import { clamp, lerp } from '../../core/math';
import type { RoadQuery, RoadSample } from './RoadField';

const CELL = 18;
/** 粗網格不需要每個取樣點。 */
const SAMPLE_STRIDE = 3;

/**
 * 離賽道較遠處的距離與路面高度。
 * RoadField 只搜尋附近的格子，遠處以這份預先算好的粗網格內插，讓地形可以連續延伸到地圖邊緣。
 */
export class DistantRoads {
  private readonly columns: number;
  private readonly rows: number;
  private readonly edges: Float32Array;
  private readonly heights: Float32Array;

  constructor(samples: readonly RoadSample[], private readonly minX: number, private readonly minZ: number, maxX: number, maxZ: number) {
    this.columns = Math.ceil((maxX - minX) / CELL) + 2;
    this.rows = Math.ceil((maxZ - minZ) / CELL) + 2;
    this.edges = new Float32Array(this.columns * this.rows);
    this.heights = new Float32Array(this.columns * this.rows);
    const sparse = samples.filter((_, i) => i % SAMPLE_STRIDE === 0);
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.columns; c++) this.measure(sparse, minX + c * CELL, minZ + r * CELL, r * this.columns + c);
    }
  }

  query(x: number, z: number, out: RoadQuery): RoadQuery {
    const gx = clamp((x - this.minX) / CELL, 0, this.columns - 1.001);
    const gz = clamp((z - this.minZ) / CELL, 0, this.rows - 1.001);
    out.edge = this.sample(this.edges, gx, gz);
    out.height = this.sample(this.heights, gx, gz);
    return out;
  }

  /** 高度依距離加權平均；只取最近的路段會在兩段路的中線產生斷層。 */
  private measure(samples: readonly RoadSample[], x: number, z: number, index: number): void {
    let nearest = Infinity;
    let height = 0;
    let total = 0;
    for (const s of samples) {
      const distance = Math.hypot(x - s.x, z - s.z);
      nearest = Math.min(nearest, distance - s.limit);
      const weight = 1 / (distance + 1) ** 3;
      height += s.y * weight;
      total += weight;
    }
    this.edges[index] = nearest;
    this.heights[index] = total > 0 ? height / total : 0;
  }

  private sample(values: Float32Array, gx: number, gz: number): number {
    const c = Math.floor(gx);
    const i = Math.floor(gz) * this.columns + c;
    const row = i + this.columns;
    return lerp(lerp(values[i], values[i + 1], gx - c), lerp(values[row], values[row + 1], gx - c), gz - Math.floor(gz));
  }
}
