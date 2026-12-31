import { InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import type { RoadQuery } from '../environment/RoadField';
import type { SceneryContext } from './scatter';

export interface OpenSpot {
  readonly x: number;
  readonly z: number;
  /** 到最近路面邊緣的距離。 */
  readonly room: number;
}

const GRID = 12;
/** 超過 RoadField 的搜尋範圍時回傳的保守距離。 */
const BEYOND_SEARCH = 48;

/** 賽道範圍內的空地，由最寬敞的開始排列；彼此至少相隔 apart。 */
export const openSpots = ({ field }: Pick<SceneryContext, 'field'>, minRoom: number, apart: number, margin = 0): OpenSpot[] => {
  const query: RoadQuery = { edge: 0, height: 0 };
  const spots: OpenSpot[] = [];
  for (let x = field.minX - margin; x <= field.maxX + margin; x += GRID) {
    for (let z = field.minZ - margin; z <= field.maxZ + margin; z += GRID) {
      const room = Math.min(field.query(x, z, true, query).edge, BEYOND_SEARCH);
      if (room >= minRoom) spots.push({ x, z, room });
    }
  }
  spots.sort((a, b) => b.room - a.room);
  const chosen: OpenSpot[] = [];
  for (const spot of spots) if (chosen.every((c) => Math.hypot(c.x - spot.x, c.z - spot.z) >= apart)) chosen.push(spot);
  return chosen;
};

/** 沿所有路面等距放置同一個模型（橋下桁架、吊桿等），略過斷口與翻滾路段。 */
export const alongDeck = (ctx: SceneryContext, geometry: BufferGeometry, material: Material, spacing: number, drop: number, stretch: (halfWidth: number) => Vector3, overlap = 0): void => {
  const { track, roll } = ctx;
  const matrices: Matrix4[] = [];
  const up = new Vector3(0, 1, 0);
  for (const ribbon of track.ribbons) {
    for (let s = spacing / 2; s < ribbon.length - spacing / 2; s += spacing) {
      const i = ribbon.indexAt(s);
      const isMain = ribbon === track.main;
      if (isMain && [-0.5, 0, 0.5].some((k) => track.isGapAt(s + k * spacing))) continue;
      if (roll?.contains(ribbon, s)) continue;
      // 岔路與主線重疊的部分由主線負責
      if (!isMain && track.isInsideOther(ribbon, ribbon.px[i], ribbon.py[i], ribbon.pz[i], overlap)) continue;
      const rotation = new Quaternion().setFromAxisAngle(up, ribbon.yawAt(s));
      matrices.push(new Matrix4().compose(new Vector3(ribbon.px[i], ribbon.py[i] - drop, ribbon.pz[i]), rotation, stretch(ribbon.hw[i] + ribbon.shoulder)));
    }
  }
  const mesh = new InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  ctx.group.add(mesh);
};
