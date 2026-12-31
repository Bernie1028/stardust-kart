import { BufferAttribute, BufferGeometry, Color, DataTexture, FloatType, LinearFilter, Mesh, MeshStandardMaterial, RedFormat, ShaderChunk, type Texture } from 'three';
import { clamp, lerp, smoothstep } from '../../core/math';
import type { ThemeDef, ThemeId } from '../../data/types';
import { editShader } from '../shading';
import { applyGrain, GRAIN } from '../surface';
import { applyCaustics } from '../caustics';
import { THEME_TRAITS } from '../traits';
import { DistantRoads } from './DistantRoads';
import { applyFlowerFields } from './flowerFields';
import type { RoadField, RoadQuery, RoadSample } from './RoadField';
import { TERRAIN_PROFILES, type TerrainProfile } from './terrainProfiles';

const MARGIN = 330;
const CELL_SIZE = 4.5;
/** 地形在路面下方的深度，確保不會穿出路面。 */
const SINK = 0.55;
const BRIDGE_CLEARANCE = 5;
/** 附近查詢保證涵蓋約 57 公尺，必須在此之前完全換成遠距離資料。 */
const FAR_BLEND_START = 14;
const FAR_BLEND_END = 50;
/** 整條賽道都是高架橋時，沒有地面路段可供貼合。 */
const NO_ROAD: RoadQuery = { edge: 400, height: 4 };
const DETAIL_SCALE = 1 / 9;
/** 峭壁水平岩層的明暗強度。 */
const STRATA: Readonly<Record<ThemeId, number>> = { coral: 0.25, canyon: 0.26, aurora: 0.08, neon: 0, meadow: 0, abyss: 0.3, clockwork: 0, orbit: 0 };

const cliffNormals = ShaderChunk.normal_fragment_maps.replace(
  /texture2D\( normalMap, vNormalMapUv \)/g, 'mix( texture2D( normalMap, vNormalMapUv ), texture2D( normalMap, sideUv ), steep )',
);

/** 依賽道自動貼合的高度場地形。 */
export class Terrain {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  readonly minX: number;
  readonly minZ: number;
  readonly sizeX: number;
  readonly sizeZ: number;
  private readonly columns: number;
  private readonly rows: number;
  private readonly heights: Float32Array;
  private readonly profile: TerrainProfile;
  private readonly farAll: DistantRoads | null;
  private readonly farGround: DistantRoads | null;
  private readonly query: RoadQuery = { edge: 0, height: 0 };
  private readonly farQuery: RoadQuery = { edge: 0, height: 0 };

  constructor(theme: ThemeDef, private readonly field: RoadField, detail: Texture) {
    this.profile = TERRAIN_PROFILES[theme.id];
    this.minX = field.minX - MARGIN;
    this.minZ = field.minZ - MARGIN;
    this.columns = Math.ceil((field.maxX + MARGIN - this.minX) / CELL_SIZE) + 1;
    this.rows = Math.ceil((field.maxZ + MARGIN - this.minZ) / CELL_SIZE) + 1;
    this.sizeX = (this.columns - 1) * CELL_SIZE;
    this.sizeZ = (this.rows - 1) * CELL_SIZE;
    const distant = (samples: readonly RoadSample[]): DistantRoads | null =>
      (samples.length > 0 ? new DistantRoads(samples, this.minX, this.minZ, this.minX + this.sizeX, this.minZ + this.sizeZ) : null);
    this.farAll = distant(field.samples);
    this.farGround = distant(field.samples.filter((s) => !s.bridge));
    this.heights = new Float32Array(this.columns * this.rows);
    const edges = new Float32Array(this.heights.length);
    this.forEachVertex((x, z, i) => {
      this.heights[i] = this.computeHeight(x, z);
      edges[i] = this.query.edge;
    });
    this.mesh = new Mesh(this.buildGeometry(theme, edges), this.buildMaterial(theme, detail));
    this.mesh.receiveShadow = true;
  }

  heightAt(x: number, z: number): number {
    const gx = clamp((x - this.minX) / CELL_SIZE, 0, this.columns - 1.001);
    const gz = clamp((z - this.minZ) / CELL_SIZE, 0, this.rows - 1.001);
    const c = Math.floor(gx);
    const r = Math.floor(gz);
    const i = r * this.columns + c;
    return lerp(
      lerp(this.heights[i], this.heights[i + 1], gx - c),
      lerp(this.heights[i + this.columns], this.heights[i + this.columns + 1], gx - c),
      gz - r,
    );
  }

  /** 供水面計算深度與岸邊泡沫。 */
  createHeightTexture(): DataTexture {
    const texture = new DataTexture(this.heights, this.columns, this.rows, RedFormat, FloatType);
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  private forEachVertex(visit: (x: number, z: number, index: number) => void): void {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.columns; c++) visit(this.minX + c * CELL_SIZE, this.minZ + r * CELL_SIZE, r * this.columns + c);
    }
  }

  private computeHeight(x: number, z: number): number {
    const bridge = this.field.query(x, z, true, this.query);
    const ceiling = bridge.edge < 6 ? bridge.height - BRIDGE_CLEARANCE : Infinity;
    const allEdge = this.extend(bridge, this.farAll, x, z).edge;
    const { edge, height } = this.extend(this.field.query(x, z, false, this.query), this.farGround, x, z);
    const natural = this.profile.height(x, z, Math.min(edge, allEdge), height);
    const nearRoad = edge < 3.5;
    const road = height - SINK;
    const result = nearRoad ? road : lerp(road, natural, smoothstep(3.5, this.profile.blend, edge));
    // 高架橋下方必須留出空間；若同時有地面路段則以地面路段為準
    return nearRoad ? result : Math.min(result, ceiling);
  }

  /** 由精確的附近查詢平滑銜接到遠處的粗網格。 */
  private extend(near: RoadQuery, distant: DistantRoads | null, x: number, z: number): RoadQuery {
    if (!distant) return Object.assign(near, NO_ROAD);
    if (near.edge < FAR_BLEND_START) return near;
    const far = distant.query(x, z, this.farQuery);
    const t = Number.isFinite(near.edge) ? smoothstep(FAR_BLEND_START, FAR_BLEND_END, near.edge) : 1;
    near.edge = t === 1 ? far.edge : lerp(near.edge, far.edge, t);
    near.height = t === 1 ? far.height : lerp(near.height, far.height, t);
    return near;
  }

  private buildGeometry(theme: ThemeDef, edges: Float32Array): BufferGeometry {
    const count = this.heights.length;
    const position = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const color = new Float32Array(count * 3);
    const ground = new Color(theme.ground);
    const alt = new Color(theme.groundAlt);
    const cliff = new Color(theme.cliff);
    const mixed = new Color();
    this.forEachVertex((x, z, i) => {
      const h = this.heights[i];
      position.set([x, h, z], i * 3);
      uv.set([x * DETAIL_SCALE, z * DETAIL_SCALE], i * 2);
      const slope = this.slopeAt(i);
      const tint = this.profile.tint(x, z, h, slope, edges[i]);
      mixed.copy(ground).lerp(alt, tint.alt).lerp(cliff, tint.cliff);
      mixed.toArray(color, i * 3);
    });
    const index = new Uint32Array((this.columns - 1) * (this.rows - 1) * 6);
    let k = 0;
    for (let r = 0; r < this.rows - 1; r++) {
      for (let c = 0; c < this.columns - 1; c++) {
        const a = r * this.columns + c;
        const b = a + 1;
        const d = a + this.columns;
        index.set([a, d, b, b, d, d + 1], k);
        k += 6;
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    geometry.setAttribute('color', new BufferAttribute(color, 3));
    // 只有花田需要知道離路面多遠
    if (theme.id === 'meadow') geometry.setAttribute('aEdge', new BufferAttribute(edges, 1));
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeVertexNormals();
    return geometry;
  }

  /** 以兩側高度計算坡度，山脊兩邊的顏色才會對稱。 */
  private slopeAt(i: number): number {
    const { heights, columns } = this;
    const c = i % columns;
    const row = i - c;
    const left = heights[row + Math.max(c - 1, 0)];
    const right = heights[row + Math.min(c + 1, columns - 1)];
    const up = heights[Math.max(i - columns, c)];
    const down = heights[i + columns < heights.length ? i + columns : i];
    return Math.hypot(right - left, down - up) / (2 * CELL_SIZE);
  }

  private buildMaterial(theme: ThemeDef, detail: Texture): MeshStandardMaterial {
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, normalMap: detail });
    material.normalScale.setScalar(0.55);
    // 以雜訊貼圖的高度通道調變顏色，打破大面積單色
    const strata = STRATA[theme.id];
    editShader(material, `terrain-${theme.id}`, (shader) => {
      applyGrain(shader, GRAIN.ground);
      shader.vertexShader = `varying vec3 vGround; varying vec3 vGroundWorld;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n      vGround = vec3(position.y, normal.y, 0.0);\n      vGroundWorld = position;');
      shader.fragmentShader = `varying vec3 vGround; varying vec3 vGroundWorld;\n${shader.fragmentShader}`.replace(
        '#include <normal_fragment_maps>', cliffNormals,
      ).replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // 峭壁改用側面投影，避免紋理由上往下被拉長
        float steep = smoothstep(0.9, 0.62, vGround.y);
        vec2 sideUv = vec2(vGroundWorld.x + vGroundWorld.z, vGroundWorld.y) * ${DETAIL_SCALE.toFixed(4)};
        float detailA = mix(texture2D(normalMap, vNormalMapUv).a, texture2D(normalMap, sideUv).a, steep);
        float detailB = texture2D(normalMap, vNormalMapUv * 0.13).a;
        float detailC = texture2D(normalMap, vNormalMapUv * 0.037 + 0.3).a;
        diffuseColor.rgb *= 0.58 + detailA * 0.46 + detailB * 0.42;
        diffuseColor.rgb *= mix(vec3(0.84, 0.93, 0.9), vec3(1.14, 1.08, 0.94), smoothstep(0.35, 0.65, detailC));
        float layer = vGround.x * 0.17 + detailB * 1.1 + detailC * 2.4;
        float band = smoothstep(0.1, 0.5, fract(layer)) * smoothstep(1.0, 0.6, fract(layer));
        diffuseColor.rgb *= 1.0 + (band - 0.55) * steep * ${strata.toFixed(2)};`,
      );
      if (theme.id === 'meadow') applyFlowerFields(shader);
      if (THEME_TRAITS[theme.id].caustics) applyCaustics(shader);
    });
    return material;
  }
}
