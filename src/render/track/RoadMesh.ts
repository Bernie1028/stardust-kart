import { Color, Group, Mesh, MeshStandardMaterial, ShaderChunk, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import type { SurfaceKind, ThemeDef, ThemeId } from '../../data/types';
import type { Ribbon } from '../../sim/track/Ribbon';
import type { Track } from '../../sim/track/Track';
import { LOOKS } from '../look';
import { editShader } from '../shading';
import { applyGrain, GRAIN, withGrain } from '../surface';
import { createRoadTexture } from '../textures';
import { applyCaustics, createSunkenMaterial } from '../caustics';
import { THEME_TRAITS } from '../traits';
import { addJoin, clipAtJoin, Junctions } from './junction';
import { buildStrip, type Facet } from './strip';

/** 不同層的高度差，讓岔路與主線交疊處有固定的前後順序。 */
const LAYER = { road: 0, branchRoad: -0.04, shoulder: -0.1, branchShoulder: -0.14, curb: 0.035 } as const;
const CURB_WIDTH = 0.85;
const CURB_CURVATURE = 0.011;
const SKIRT_DROP = 3.2;
/** 護欄腳邊的接觸陰影寬度。 */
const WALL_SHADE_WIDTH = 1.3;
const DECK_THICKNESS = 1.5;
/** 路緣線所在的範圍（占路寬的比例）。 */
const LINE_ZONE = 0.075;
/** 岔路的泥土散落到主線的範圍（占路寬的比例）。 */
const SPILL_REACH = 0.2;

/** 泥土岔路的底色；沒列出的主題用紅土。 */
const DIRT: Partial<Record<ThemeId, string>> = { coral: '#b88a55', meadow: '#b99a72' };

const surfaceStyle = (theme: ThemeDef, kind: SurfaceKind): string => {
  if (kind === 'ice') return '#9fd0ee';
  if (kind === 'dirt') return DIRT[theme.id] ?? '#a8653a';
  return theme.road;
};

/** 建立所有路面、路緣石、路肩與橋面側裙。 */
export const createRoads = (track: Track, theme: ThemeDef, detail: Texture): Group => {
  const group = new Group();
  const junctions = new Junctions(track);
  const add = (geometry: ReturnType<typeof buildStrip>, material: MeshStandardMaterial): void => {
    if (!geometry) {
      material.dispose();
      return;
    }
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  for (const ribbon of track.ribbons) {
    const isMain = ribbon === track.main;
    const surfaceOf = (i: number): SurfaceKind => (isMain ? track.surfaceAtMain(i * ribbon.step) : ribbon.surface);
    const inGap = (i: number): boolean => isMain && track.isGapAt(i * ribbon.step);
    const kinds = new Set(Array.from({ length: ribbon.count }, (_, i) => surfaceOf(i)));
    for (const kind of kinds) {
      const dy = isMain ? LAYER.road : LAYER.branchRoad;
      const section = (i: number): Facet[] | null => {
        if (surfaceOf(i) !== kind || inGap(i)) return null;
        const w = ribbon.hw[i];
        return [{ a: { lateral: -w, dy }, b: { lateral: w, dy } }];
      };
      const material = roadMaterial(theme, kind, isMain, detail);
      add(buildStrip({ ribbon, section, join: (i, lateral) => junctions.at(ribbon, i, lateral) }), isMain ? material : clipAtJoin(material));
    }
    add(shoulderStrip(ribbon, theme, isMain, inGap, junctions), clipAtJoin(shoulderMaterial(theme, detail)));
    if (isMain) {
      add(curbStrip(track, theme, inGap, junctions), clipAtJoin(withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 'concrete')));
    }
  }
  return group;
};

const roadMaterial = (theme: ThemeDef, kind: SurfaceKind, centerLine: boolean, detail: Texture): MeshStandardMaterial => {
  const { road } = THEME_TRAITS[theme.id];
  const style = { base: surfaceStyle(theme, kind), line: theme.line, centerLine, kind, pattern: road.pattern };
  const material = new MeshStandardMaterial({
    map: createRoadTexture(style), normalMap: detail,
    roughness: kind === 'ice' ? 0.12 : kind === 'road' ? LOOKS[theme.id].roadRoughness : 0.9,
    metalness: kind === 'ice' ? 0.1 : road.metalness,
  });
  material.normalScale.setScalar(kind === 'dirt' ? 1 : kind === 'ice' ? 0.12 : road.bump);
  weatherRoad(material, theme, kind, centerLine);
  if (theme.id === 'neon') {
    material.emissiveMap = createRoadTexture(style, true);
    material.emissive = new Color(1, 1, 1);
    material.emissiveIntensity = 1.6;
  }
  return material;
};

/** 大範圍的新舊色差、路邊堆積的沙塵或積雪；霓虹路面則改為濕亮的水痕。 */
const weatherRoad = (material: MeshStandardMaterial, theme: ThemeDef, kind: SurfaceKind, isMain: boolean): void => {
  const { road, caustics } = THEME_TRAITS[theme.id];
  const dirt = kind === 'ice' ? 0 : road.dust;
  const { puddles } = road;
  editShader(material, `road-${theme.id}-${kind}-${isMain}`, (shader) => {
    if (kind !== 'ice') applyGrain(shader, kind === 'dirt' ? GRAIN.ground : GRAIN[road.grain]);
    shader.uniforms.uDirt = { value: new Color(theme.ground) };
    shader.fragmentShader = `uniform vec3 uDirt;\n${shader.fragmentShader}`
      .replace('#include <map_fragment>', `#include <map_fragment>
        float wearA = texture2D(normalMap, vMapUv * vec2(0.6, 0.21)).a;
        float wearB = texture2D(normalMap, vMapUv * vec2(2.3, 1.9)).a;
        diffuseColor.rgb *= 0.8 + wearA * 0.4;
        float roadSide = min(vMapUv.x, 1.0 - vMapUv.x);
        float dust = smoothstep(0.03 + wearB * 0.13, 0.0, roadSide) * ${dirt.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, uDirt * 0.92, dust);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        // 車輪常走的位置較光滑，磨損處較粗糙
        float tread = exp(-pow2((roadSide - 0.3) / 0.1));
        roughnessFactor = clamp(roughnessFactor + dust * 0.3 + (wearA - 0.5) * 0.35 - tread * 0.08 - smoothstep(0.52, 0.42, wearA) * ${puddles.toFixed(2)}, 0.08, 1.0);`);
    if (caustics && kind !== 'ice') applyCaustics(shader);
    if (theme.id === 'neon') shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // 護欄燈管映在濕路面邊緣的色光
        totalEmissiveRadiance += vec3(1.0, 0.05, 0.46) * exp(-roadSide * 14.0) * (0.5 + wearA) * 0.16${isMain ? ' * step(entrance, 0.0)' : ''};`);
    // 會展開 emissivemap_fragment，必須放在其他修改之後
    if (isMain) openEntrance(shader, theme);
  });
};

/** 主線在岔路入口處不畫路緣線，並讓岔路的泥土或積雪散落到路邊。 */
const openEntrance = (shader: WebGLProgramParametersWithUniforms, theme: ThemeDef): void => {
  addJoin(shader);
  const spill = new Color(DIRT[theme.id] ?? (theme.id === 'aurora' ? '#cfe4f2' : '#a8653a'));
  shader.uniforms.uSpill = { value: spill };
  shader.fragmentShader = `uniform vec3 uSpill;\n${shader.fragmentShader}`
    .replace('#include <map_fragment>', `
        float entrance = vJoin.y - abs(vJoin.x);
        // 以旁邊的路面取代路緣線；沿用原本的導數，切換處才不會取到過小的貼圖層級
        vec2 roadUv = vMapUv;
        float lineSide = min(roadUv.x, 1.0 - roadUv.x);
        if (entrance > 0.0 && lineSide < ${LINE_ZONE}) roadUv.x += (roadUv.x < 0.5 ? 2.0 : -2.0) * (${LINE_ZONE} - lineSide);
        diffuseColor *= textureGrad(map, roadUv, dFdx(vMapUv), dFdy(vMapUv));`)
    .replace('float dust =', `float spill = vJoin.z * smoothstep(0.0, 1.6, entrance) * smoothstep(${SPILL_REACH.toFixed(3)}, 0.0, roadSide + (wearB - 0.5) * 0.3 + (wearA - 0.5) * 0.2);
        diffuseColor.rgb = mix(diffuseColor.rgb, uSpill * (0.7 + wearB * 0.5), spill * 0.9);
        float dust = step(entrance, 0.0) *`);
  if (theme.id !== 'neon') return;
  shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
    ShaderChunk.emissivemap_fragment.replace('texture2D( emissiveMap, vEmissiveMapUv )', 'textureGrad(emissiveMap, roadUv, dFdx(vMapUv), dFdy(vMapUv))'));
};

const shoulderMaterial = (theme: ThemeDef, detail: Texture): MeshStandardMaterial => {
  const { floating, caustics } = THEME_TRAITS[theme.id];
  if (caustics) return createSunkenMaterial('ground', { normalMap: detail });
  const material = new MeshStandardMaterial({ vertexColors: true, normalMap: detail, roughness: floating ? 0.4 : 0.95, metalness: floating ? 0.4 : 0 });
  material.normalScale.setScalar(floating ? 0.1 : 0.6);
  return withGrain(material, floating ? THEME_TRAITS[theme.id].road.grain : 'ground');
};

const shoulderStrip = (ribbon: Ribbon, theme: ThemeDef, isMain: boolean, inGap: (i: number) => boolean, junctions: Junctions) => {
  const ground = new Color(theme.ground).multiplyScalar(0.97);
  const skirt = new Color(theme.ground).lerp(new Color(theme.cliff), 0.45);
  const deck = new Color(THEME_TRAITS[theme.id].floating ? theme.wall : theme.cliff).multiplyScalar(0.8);
  const groundShade = ground.clone().multiplyScalar(0.55);
  const deckShade = deck.clone().multiplyScalar(0.55);
  const dy = isMain ? LAYER.shoulder : LAYER.branchShoulder;
  // 主線路肩讓出岔路路面；岔路路肩則整個讓給主線
  const extra = isMain ? 0 : junctions.mainShoulder;
  return buildStrip({
    ribbon, repeat: 9, join: (i, lateral) => junctions.at(ribbon, i, lateral, extra),
    section: (i) => {
      if (inGap(i)) return null;
      const inner = ribbon.hw[i] - 0.05;
      const outer = ribbon.hw[i] + ribbon.shoulder;
      const bridge = ribbon.bridge[i] === 1;
      const reach = bridge ? 0 : 2.4;
      const drop = dy - (bridge ? DECK_THICKNESS : SKIRT_DROP);
      const side = bridge ? deck : skirt;
      const top = bridge ? deck : ground;
      const shaded = bridge ? deckShade : groundShade;
      const blend = Math.max(inner, outer - WALL_SHADE_WIDTH);
      // 沒有護欄的接合處也不該有護欄的陰影
      const [left, right] = [-1, 1].map((sign) => (junctions.isInside(ribbon, i, sign * outer, 2) ? top : shaded));
      return [
        { a: { lateral: -outer - reach, dy: drop }, b: { lateral: -outer, dy }, color: side },
        { a: { lateral: -outer, dy }, b: { lateral: -blend, dy }, color: left, colorB: top },
        { a: { lateral: -blend, dy }, b: { lateral: -inner, dy }, color: top },
        { a: { lateral: inner, dy }, b: { lateral: blend, dy }, color: top },
        { a: { lateral: blend, dy }, b: { lateral: outer, dy }, color: top, colorB: right },
        { a: { lateral: outer, dy }, b: { lateral: outer + reach, dy: drop }, color: side },
        { a: { lateral: outer, dy: drop }, b: { lateral: -outer, dy: drop }, color: side, solid: true },
      ];
    },
  });
};

/** 只在彎道放置紅白路緣石，同時提示玩家即將過彎。 */
const curbStrip = (track: Track, theme: ThemeDef, inGap: (i: number) => boolean, junctions: Junctions) => {
  const ribbon = track.main;
  const colors = [new Color(theme.curbA), new Color(theme.curbB)];
  return buildStrip({
    ribbon,
    // 岔路入口不放路緣石
    join: (i, lateral) => junctions.at(ribbon, i, lateral),
    section: (i) => {
      if (inGap(i) || Math.abs(ribbon.curvature[i]) < CURB_CURVATURE) return null;
      const w = ribbon.hw[i];
      const color = colors[i % 2];
      return [
        { a: { lateral: -w - 0.1, dy: LAYER.curb }, b: { lateral: -w + CURB_WIDTH, dy: LAYER.curb }, color },
        { a: { lateral: w - CURB_WIDTH, dy: LAYER.curb }, b: { lateral: w + 0.1, dy: LAYER.curb }, color },
      ];
    },
  });
};
