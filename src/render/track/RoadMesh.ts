import { Color, Group, Mesh, MeshStandardMaterial, type Texture } from 'three';
import type { SurfaceKind, ThemeDef } from '../../data/types';
import type { Ribbon } from '../../sim/track/Ribbon';
import type { Track } from '../../sim/track/Track';
import { LOOKS } from '../look';
import { editShader } from '../shading';
import { applyGrain, GRAIN, withGrain } from '../surface';
import { createRoadTexture } from '../textures';
import { buildStrip, type Facet } from './strip';

/** 不同層的高度差，讓岔路與主線交疊處有固定的前後順序。 */
const LAYER = { road: 0, branchRoad: -0.04, shoulder: -0.1, branchShoulder: -0.14, curb: 0.035 } as const;
const CURB_WIDTH = 0.85;
const CURB_CURVATURE = 0.011;
const SKIRT_DROP = 3.2;
/** 護欄腳邊的接觸陰影寬度。 */
const WALL_SHADE_WIDTH = 1.3;
const DECK_THICKNESS = 1.5;

const surfaceStyle = (theme: ThemeDef, kind: SurfaceKind): string => {
  if (kind === 'ice') return '#9fd0ee';
  if (kind === 'dirt') return theme.id === 'coral' ? '#b88a55' : '#a8653a';
  return theme.road;
};

/** 岔路中心仍在主路面上的區段；由主路面負責顯示，避免兩層路面互相穿插。 */
const samplesOnMain = (track: Track, ribbon: Ribbon): boolean[] =>
  Array.from({ length: ribbon.count }, (_, i) =>
    ribbon !== track.main && track.isInsideOther(ribbon, ribbon.px[i], ribbon.py[i], ribbon.pz[i], track.main.shoulder + 1));

/** 建立所有路面、路緣石、路肩與橋面側裙。 */
export const createRoads = (track: Track, theme: ThemeDef, detail: Texture): Group => {
  const group = new Group();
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
    const covered = samplesOnMain(track, ribbon);
    const inGap = (i: number): boolean => covered[i] || (isMain && track.isGapAt(i * ribbon.step));
    const kinds = new Set(Array.from({ length: ribbon.count }, (_, i) => surfaceOf(i)));
    for (const kind of kinds) {
      const dy = isMain ? LAYER.road : LAYER.branchRoad;
      const section = (i: number): Facet[] | null => {
        if (surfaceOf(i) !== kind || inGap(i)) return null;
        const w = ribbon.hw[i];
        return [{ a: { lateral: -w, dy }, b: { lateral: w, dy } }];
      };
      add(buildStrip({ ribbon, section }), roadMaterial(theme, kind, isMain, detail));
    }
    add(shoulderStrip(ribbon, theme, isMain, inGap), shoulderMaterial(theme, detail));
    if (isMain) {
      add(curbStrip(track, theme, inGap), withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 'concrete'));
    }
  }
  return group;
};

const roadMaterial = (theme: ThemeDef, kind: SurfaceKind, centerLine: boolean, detail: Texture): MeshStandardMaterial => {
  const style = { base: surfaceStyle(theme, kind), line: theme.line, centerLine, kind };
  const material = new MeshStandardMaterial({
    map: createRoadTexture(style), normalMap: detail,
    roughness: kind === 'ice' ? 0.12 : kind === 'road' ? LOOKS[theme.id].roadRoughness : 0.9,
    metalness: kind === 'ice' ? 0.1 : theme.id === 'neon' ? 0.35 : 0,
  });
  material.normalScale.setScalar(kind === 'dirt' ? 1 : kind === 'ice' ? 0.12 : theme.id === 'neon' ? 0.1 : 0.35);
  weatherRoad(material, theme, kind);
  if (theme.id === 'neon') {
    material.emissiveMap = createRoadTexture(style, true);
    material.emissive = new Color(1, 1, 1);
    material.emissiveIntensity = 1.6;
  }
  return material;
};

/** 大範圍的新舊色差、路邊堆積的沙塵或積雪；霓虹路面則改為濕亮的水痕。 */
const weatherRoad = (material: MeshStandardMaterial, theme: ThemeDef, kind: SurfaceKind): void => {
  const dirt = theme.id === 'neon' || kind === 'ice' ? 0 : 0.8;
  const puddles = theme.id === 'neon' ? 0.13 : 0;
  editShader(material, `road-${theme.id}-${kind}`, (shader) => {
    if (kind !== 'ice') applyGrain(shader, theme.id === 'neon' ? GRAIN.wetAsphalt : kind === 'dirt' ? GRAIN.ground : GRAIN.asphalt);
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
    if (theme.id === 'neon') shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // 護欄燈管映在濕路面邊緣的色光
        totalEmissiveRadiance += vec3(1.0, 0.05, 0.46) * exp(-roadSide * 14.0) * (0.5 + wearA) * 0.16;`);
  });
};

const shoulderMaterial = (theme: ThemeDef, detail: Texture): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({
    vertexColors: true, normalMap: detail, roughness: theme.id === 'neon' ? 0.4 : 0.95, metalness: theme.id === 'neon' ? 0.4 : 0,
  });
  material.normalScale.setScalar(theme.id === 'neon' ? 0.1 : 0.6);
  return withGrain(material, theme.id === 'neon' ? 'wetAsphalt' : 'ground');
};

const shoulderStrip = (ribbon: Ribbon, theme: ThemeDef, isMain: boolean, inGap: (i: number) => boolean) => {
  const ground = new Color(theme.ground).multiplyScalar(0.97);
  const skirt = new Color(theme.ground).lerp(new Color(theme.cliff), 0.45);
  const deck = new Color(theme.id === 'neon' ? theme.wall : theme.cliff).multiplyScalar(0.8);
  const groundShade = ground.clone().multiplyScalar(0.55);
  const deckShade = deck.clone().multiplyScalar(0.55);
  const dy = isMain ? LAYER.shoulder : LAYER.branchShoulder;
  return buildStrip({
    ribbon, repeat: 9,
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
      return [
        { a: { lateral: -outer - reach, dy: drop }, b: { lateral: -outer, dy }, color: side },
        { a: { lateral: -outer, dy }, b: { lateral: -blend, dy }, color: shaded, colorB: top },
        { a: { lateral: -blend, dy }, b: { lateral: -inner, dy }, color: top },
        { a: { lateral: inner, dy }, b: { lateral: blend, dy }, color: top },
        { a: { lateral: blend, dy }, b: { lateral: outer, dy }, color: top, colorB: shaded },
        { a: { lateral: outer, dy }, b: { lateral: outer + reach, dy: drop }, color: side },
        { a: { lateral: outer, dy: drop }, b: { lateral: -outer, dy: drop }, color: side },
      ];
    },
  });
};

/** 只在彎道放置紅白路緣石，同時提示玩家即將過彎。 */
const curbStrip = (track: Track, theme: ThemeDef, inGap: (i: number) => boolean) => {
  const ribbon = track.main;
  const crossesBranch = (i: number, side: number): boolean => {
    const lateral = side * (ribbon.hw[i] + 1);
    return track.isInsideOther(ribbon, ribbon.px[i] - ribbon.tz[i] * lateral, ribbon.py[i], ribbon.pz[i] + ribbon.tx[i] * lateral, 0.5);
  };
  const colors = [new Color(theme.curbA), new Color(theme.curbB)];
  return buildStrip({
    ribbon,
    section: (i) => {
      if (inGap(i) || Math.abs(ribbon.curvature[i]) < CURB_CURVATURE) return null;
      const w = ribbon.hw[i];
      const color = colors[i % 2];
      // 岔路入口不放路緣石；寬度縮為零以維持每段面數一致
      const left = crossesBranch(i, -1) ? 0 : CURB_WIDTH;
      const right = crossesBranch(i, 1) ? 0 : CURB_WIDTH;
      return [
        { a: { lateral: -w - (left && 0.1), dy: LAYER.curb }, b: { lateral: -w + left, dy: LAYER.curb }, color },
        { a: { lateral: w - right, dy: LAYER.curb }, b: { lateral: w + (right && 0.1), dy: LAYER.curb }, color },
      ];
    },
  });
};
