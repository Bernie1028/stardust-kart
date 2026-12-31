import { Color, Euler, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Group, type Material } from 'three';
import type { Rng } from '../../core/Rng';
import type { ThemeDef } from '../../data/types';
import { isOnCowPath } from '../../sim/race/animals';
import type { Track } from '../../sim/track/Track';
import type { RoadRoll } from '../track/RoadRoll';
import type { RoadField, RoadQuery } from '../environment/RoadField';
import type { Terrain } from '../environment/Terrain';
import type { QualityPreset } from '../quality';

export interface SceneryContext {
  readonly group: Group;
  readonly track: Track;
  readonly roll: RoadRoll | null;
  readonly theme: ThemeDef;
  readonly terrain: Terrain | null;
  readonly field: RoadField;
  readonly quality: QualityPreset;
  readonly rng: Rng;
  /** 玩家要求減少動態效果。 */
  readonly calm: boolean;
}

export interface ScatterOptions {
  readonly geometry: BufferGeometry;
  readonly material: Material;
  readonly count: number;
  /** 距離賽道邊緣的範圍。 */
  readonly edge: readonly [number, number];
  readonly height?: readonly [number, number];
  readonly maxSlope?: number;
  readonly scale: readonly [number, number];
  readonly tilt?: number;
  readonly sink?: number;
  readonly castShadow?: boolean;
  /** 隨機挑選的顏色，或依位置決定；回傳 null 代表此處不放。 */
  readonly tint?: readonly string[] | ((x: number, z: number, edge: number) => string | null);
}

const CHUNK = 130;
const ATTEMPTS = 6;

/** 依規則隨機擺放，並依區塊切成多個 InstancedMesh 讓視錐剔除有效。 */
export const scatter = (ctx: SceneryContext, options: ScatterOptions): void => {
  const { terrain, field, rng } = ctx;
  if (!terrain) return;
  const [minEdge, maxEdge] = options.edge;
  const [minHeight, maxHeight] = options.height ?? [-Infinity, Infinity];
  const query: RoadQuery = { edge: 0, height: 0 };
  const chunks = new Map<string, { matrix: Matrix4; tint: Color | null }[]>();
  const total = Math.round(options.count * ctx.quality.density);

  for (let n = 0; n < total; n++) {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const spot = pickSpot(ctx, minEdge, maxEdge);
      const { edge } = field.query(spot.x, spot.z, true, query);
      if (edge < minEdge || edge > maxEdge) continue;
      if (minEdge > 1 && isOnCowPath(ctx.track, spot.x, spot.z, 1.5)) continue;
      const y = terrain.heightAt(spot.x, spot.z);
      if (y < minHeight || y > maxHeight) continue;
      const slope = Math.hypot(terrain.heightAt(spot.x + 2, spot.z) - y, terrain.heightAt(spot.x, spot.z + 2) - y) / 2;
      if (slope > (options.maxSlope ?? 0.8)) continue;
      const placed = typeof options.tint === 'function' ? options.tint(spot.x, spot.z, edge) : undefined;
      if (placed === null) continue;
      const tilt = options.tilt ?? 0.06;
      const rotation = new Quaternion().setFromEuler(new Euler(rng.range(-tilt, tilt), rng.range(0, Math.PI * 2), rng.range(-tilt, tilt)));
      const matrix = new Matrix4().compose(new Vector3(spot.x, y - (options.sink ?? 0.1), spot.z), rotation, new Vector3().setScalar(rng.range(...options.scale)));
      const key = `${Math.floor(spot.x / CHUNK)},${Math.floor(spot.z / CHUNK)}`;
      const list = chunks.get(key) ?? [];
      const color = Array.isArray(options.tint) ? rng.pick<string>(options.tint) : placed;
      list.push({ matrix, tint: color ? new Color(color) : null });
      chunks.set(key, list);
      break;
    }
  }
  for (const list of chunks.values()) {
    const mesh = new InstancedMesh(options.geometry, options.material, list.length);
    list.forEach(({ matrix, tint }, i) => {
      mesh.setMatrixAt(i, matrix);
      if (tint) mesh.setColorAt(i, tint);
    });
    mesh.castShadow = options.castShadow ?? true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    ctx.group.add(mesh);
  }
};

/** 以賽道取樣點為基準往外取點，讓物件集中在玩家看得到的地方。 */
const pickSpot = (ctx: SceneryContext, minEdge: number, maxEdge: number): { x: number; z: number } => {
  const { track, rng } = ctx;
  const ribbon = rng.chance(0.85) || track.ribbons.length === 1 ? track.main : track.ribbons[1];
  const i = rng.int(ribbon.count);
  const distance = minEdge + (maxEdge - minEdge) * rng.next() ** 1.5;
  const lateral = (rng.chance(0.5) ? 1 : -1) * (ribbon.hw[i] + ribbon.shoulder + distance);
  const p = { x: 0, y: 0, z: 0 };
  ribbon.pointAt(i * ribbon.step, lateral, p);
  return p;
};
