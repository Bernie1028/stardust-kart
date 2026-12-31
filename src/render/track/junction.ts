import { MeshDepthMaterial, type Material, type Mesh, type WebGLProgramParametersWithUniforms } from 'three';
import { loopDelta } from '../../core/math';
import type { Projection, Ribbon } from '../../sim/track/Ribbon';
import type { Track } from '../../sim/track/Track';
import { editShader } from '../shading';

/**
 * 岔路接合處的外觀。兩條路面在接合處重疊，由像素依「在另一條路的哪個位置」裁切：
 * 岔路鋪到主線路緣為止，主線的路肩在岔路路面範圍內讓開，因此接縫是平順的曲線，不受取樣間距影響。
 * 只影響顯示，路線與手感不變。
 */
export type Join = readonly [lateral: number, halfWidth: number, spill: number];

/** 高度差超過這個值就是上下交疊，不是接合。 */
const SAME_LEVEL = 2.5;
/** 岔路起訖點外仍需檢查的主線距離。 */
const RANGE_MARGIN = 20;
/** 兩側各多鋪這麼寬並藏在另一層下方，避免接縫露出縫隙。 */
const OVERLAP = 0.12;

const newProjection = (): Projection => ({ index: 0, u: 0, s: 0, lateral: 0, distSq: 0 });

export class Junctions {
  private readonly neighbours = new Map<Ribbon, readonly (Ribbon | null)[]>();
  readonly mainShoulder: number;
  private readonly found = newProjection();

  constructor(private readonly track: Track) {
    this.mainShoulder = track.main.shoulder;
    for (const ribbon of track.ribbons) {
      this.neighbours.set(ribbon, Array.from({ length: ribbon.count }, (_, i) => this.neighbourOf(ribbon, i)));
    }
  }

  /** ribbon 取樣 i、橫向 lateral 處，在相接的另一條路上的位置；extra 為額外算入的寬度。沒有相接時半寬為負。 */
  at(ribbon: Ribbon, i: number, lateral: number, extra = 0): Join {
    const other = this.neighbours.get(ribbon)?.[i];
    if (!other) return [0, -1, 0];
    this.project(ribbon, i, lateral, other);
    return [this.found.lateral, other.hw[this.found.index] + extra, other.surface === 'road' ? 0 : 1];
  }

  /** 同 at，但以含路肩的可行駛範圍計算，供護欄使用。 */
  atLimit(ribbon: Ribbon, i: number, lateral: number): Join {
    return this.at(ribbon, i, lateral, this.neighbours.get(ribbon)?.[i]?.shoulder ?? 0);
  }

  /** 該處是否落在另一條路的範圍內。 */
  isInside(ribbon: Ribbon, i: number, lateral: number, extra: number): boolean {
    const [at, halfWidth] = this.at(ribbon, i, lateral, extra);
    return Math.abs(at) < halfWidth;
  }

  private neighbourOf(ribbon: Ribbon, i: number): Ribbon | null {
    const { main, branches, length } = this.track;
    if (ribbon !== main) {
      const isLevel = this.gapTo(ribbon, i, main) < Infinity;
      return isLevel && !this.track.isGapAt(this.found.s) ? main : null;
    }
    const s = i * main.step;
    let best: Ribbon | null = null;
    let bestGap = Infinity;
    for (const { ribbon: branch, fromS, span } of branches) {
      const along = loopDelta(fromS + span / 2, s, length);
      if (Math.abs(along) > span / 2 + RANGE_MARGIN) continue;
      const gap = this.gapTo(main, i, branch);
      if (gap < bestGap) [best, bestGap] = [branch, gap];
    }
    return best;
  }

  /** 兩側路緣到另一條路面的最小距離；不在同一層則為 Infinity。 */
  private gapTo(ribbon: Ribbon, i: number, other: Ribbon): number {
    let nearest = Infinity;
    for (const side of [-1, 1]) {
      const lateral = side * ribbon.hw[i];
      const y = ribbon.py[i] + ribbon.bank[i] * lateral;
      this.project(ribbon, i, lateral, other);
      const { index, lateral: there } = this.found;
      if (Math.abs(other.py[index] + other.bank[index] * there - y) > SAME_LEVEL) continue;
      nearest = Math.min(nearest, Math.abs(there) - other.hw[index]);
    }
    return nearest;
  }

  private project(ribbon: Ribbon, i: number, lateral: number, other: Ribbon): void {
    other.project(ribbon.px[i] - ribbon.tz[i] * lateral, ribbon.pz[i] + ribbon.tx[i] * lateral, 0, Infinity, this.found);
  }
}

const VARYING = 'varying vec3 vJoin;';

/** 把接合資訊傳到片段著色器：vJoin.x 為橫向位置、y 為半寬、z 為鬆散路面的程度。 */
export const addJoin = (shader: WebGLProgramParametersWithUniforms): void => {
  shader.vertexShader = `attribute vec3 aJoin; ${VARYING}\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vJoin = aJoin;');
  shader.fragmentShader = `${VARYING}\n${shader.fragmentShader}`;
};

/** 讓材質不繪製落在另一條路範圍內的部分，並保留原有的著色器修改。 */
export const clipAtJoin = <T extends Material>(material: T): T => {
  const edit = material.onBeforeCompile;
  editShader(material, `${material.customProgramCacheKey()}-clipped`, (shader) => {
    edit.call(material, shader, undefined as never);
    addJoin(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  if (abs(vJoin.x) < vJoin.y - ${OVERLAP.toFixed(2)}) discard;`);
  });
  return material;
};

/** 被裁掉的部分也不該留下影子。 */
export const clipShadowAtJoin = (mesh: Mesh): void => {
  mesh.customDepthMaterial = clipAtJoin(new MeshDepthMaterial());
};
