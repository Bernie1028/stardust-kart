import type { Track } from '../../sim/track/Track';

const CELL = 24;
const SEARCH = 3;

export interface RoadQuery {
  /** 到最近可行駛範圍邊緣的距離；負值代表在路面範圍內。 */
  edge: number;
  /** 該處路面高度（多條路面重疊時取最低）。 */
  height: number;
}

export interface RoadSample {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly limit: number;
  readonly bankSlope: number;
  readonly tx: number;
  readonly tz: number;
  readonly bridge: boolean;
}

/** 以空間雜湊加速「離賽道多遠」的查詢，供地形與場景物件擺放使用。 */
export class RoadField {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** 全部取樣點，供需要遠距離查詢的地形使用。 */
  readonly samples: readonly RoadSample[];
  private readonly cells = new Map<number, RoadSample[]>();

  constructor(track: Track) {
    const samples: RoadSample[] = [];
    let [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const ribbon of track.ribbons) {
      for (let i = 0; i < ribbon.count; i++) {
        const sample: RoadSample = {
          x: ribbon.px[i], y: ribbon.py[i], z: ribbon.pz[i], limit: ribbon.hw[i] + ribbon.shoulder,
          bankSlope: ribbon.bank[i], tx: ribbon.tx[i], tz: ribbon.tz[i], bridge: ribbon.bridge[i] === 1,
        };
        samples.push(sample);
        const key = this.key(Math.floor(sample.x / CELL), Math.floor(sample.z / CELL));
        const cell = this.cells.get(key);
        if (cell) cell.push(sample);
        else this.cells.set(key, [sample]);
        minX = Math.min(minX, sample.x);
        maxX = Math.max(maxX, sample.x);
        minZ = Math.min(minZ, sample.z);
        maxZ = Math.max(maxZ, sample.z);
      }
    }
    this.samples = samples;
    this.minX = minX;
    this.maxX = maxX;
    this.minZ = minZ;
    this.maxZ = maxZ;
  }

  /** 只搜尋附近約 57 公尺，更遠時 edge 為 Infinity。includeBridges 為 false 時忽略高架路段（地形不需貼合它們）。 */
  query(x: number, z: number, includeBridges: boolean, out: RoadQuery): RoadQuery {
    out.edge = Infinity;
    out.height = Infinity;
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    let nearestHeight = 0;
    for (let i = -SEARCH; i <= SEARCH; i++) {
      for (let j = -SEARCH; j <= SEARCH; j++) {
        const cell = this.cells.get(this.key(cx + i, cz + j));
        if (!cell) continue;
        for (const s of cell) {
          if (s.bridge && !includeBridges) continue;
          const dx = x - s.x;
          const dz = z - s.z;
          const edge = Math.sqrt(dx * dx + dz * dz) - s.limit;
          const lateral = Math.max(-s.limit, Math.min(s.limit, -dx * s.tz + dz * s.tx));
          const height = s.y + s.bankSlope * lateral;
          if (edge < 3) out.height = Math.min(out.height, height);
          if (edge < out.edge) {
            out.edge = edge;
            nearestHeight = height;
          }
        }
      }
    }
    if (out.height === Infinity) out.height = nearestHeight;
    return out;
  }

  private key(cx: number, cz: number): number {
    return (cx + 2048) * 4096 + (cz + 2048);
  }
}
