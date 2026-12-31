import { Color, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import type { ThemeDef } from '../../data/types';
import type { Ribbon } from '../../sim/track/Ribbon';
import type { Track } from '../../sim/track/Track';
import { isAtCrossing } from '../../sim/race/animals';
import { glowing, NEON } from '../glow';
import { withGrain } from '../surface';
import { createSunkenMaterial } from '../caustics';
import { THEME_TRAITS } from '../traits';
import { addFencePosts, fenceFacets } from './fence';
import { clipAtJoin, clipShadowAtJoin, Junctions, type Join } from './junction';
import { buildStrip, type Facet } from './strip';

const HEIGHT = 0.85;
const THICKNESS = 0.45;
/** 牆腳陰影與頂端飾條的高度。 */
const FOOT = 0.2;
const CAP = 0.13;
const STRIPE_SAMPLES = 3;
/** 深入另一條路超過這個距離才整段略過；其餘由像素裁切，兩道護欄才會剛好相接。 */
const SEAM = 1.6;
const GLOW = 1.9;
/** 霓虹賽道：紅色只用在會掉落的邊緣，岔路護欄用薄荷綠標示入口。 */
const DANGER = '#ff3b30';
const BRANCH_LINE = '#4dffb0';

/** 護欄與危險邊緣的發光線。與其他路面重疊的部分會自動開口。 */
export const createBarriers = (track: Track, theme: ThemeDef): Group => {
  const group = new Group();
  const junctions = new Junctions(track);
  const wall = new Color(theme.wall);
  const accent = new Color(theme.wallAccent);
  const { litRails: glows, fence, caustics } = THEME_TRAITS[theme.id];

  for (const ribbon of track.ribbons) {
    for (const side of [-1, 1] as const) {
      const visible = visibleSamples(track, ribbon, side, SEAM);
      const postVisible = visibleSamples(track, ribbon, side, 0.3);
      const join = (i: number, lateral: number): Join => junctions.atLimit(ribbon, i, lateral);
      const open = side < 0 ? ribbon.leftOpen : ribbon.rightOpen;
      const edgeOf = (i: number): number => ribbon.hw[i] + ribbon.shoulder;

      const walls = buildStrip({
        ribbon, join,
        section: (i) => {
          if (!visible[i] || open[i]) return null;
          const color = Math.floor(i / STRIPE_SAMPLES) % 2 ? wall : accent;
          return fence ? fenceFacets(side, edgeOf(i), wall) : wallFacets(side, edgeOf(i), color, wall);
        },
      });
      if (walls) {
        const material = caustics ? createSunkenMaterial('concrete') : withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: glows ? 0.3 : 0 }), fence ? 'plank' : 'concrete');
        const mesh = new Mesh(walls, clipAtJoin(material));
        clipShadowAtJoin(mesh);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      if (fence) addFencePosts(group, ribbon, side, edgeOf, (i) => postVisible[i] && !open[i], wall);

      for (const atDrop of glows ? [true, false] : [true]) {
        const lines = buildStrip({
          ribbon, join,
          section: (i) => {
            if (!visible[i] || Boolean(open[i]) !== atDrop) return null;
            const inner = edgeOf(i) - (atDrop ? 0.35 : -THICKNESS * 0.25);
            const dy = atDrop ? -0.02 : HEIGHT + 0.03;
            const outer = inner + (atDrop ? 0.35 : THICKNESS * 0.5);
            return [{ a: { lateral: side < 0 ? -outer : inner, dy }, b: { lateral: side < 0 ? -inner : outer, dy } }];
          },
        });
        if (lines) group.add(new Mesh(lines, clipAtJoin(new MeshBasicMaterial({ color: lineColor(theme, atDrop, ribbon === track.main) }))));
      }
    }
  }
  return group;
};

const lineColor = (theme: ThemeDef, atDrop: boolean, isMain: boolean): Color => {
  if (theme.id !== 'neon') return new Color(theme.wallAccent).multiplyScalar(GLOW);
  if (atDrop) return glowing(DANGER, NEON.warning);
  return glowing(isMain ? theme.wallAccent : BRANCH_LINE, NEON.barrier);
};

const wallFacets = (side: 1 | -1, edge: number, color: Color, top: Color): Facet[] => {
  const inner = edge * side;
  const outer = (edge + THICKNESS) * side;
  const bevel = (edge + 0.1) * side;
  const low = -0.3;
  const facets: Facet[] = [
    { a: { lateral: inner, dy: low }, b: { lateral: inner, dy: FOOT }, color: color.clone().multiplyScalar(0.3), colorB: color.clone().multiplyScalar(0.62) },
    { a: { lateral: inner, dy: FOOT }, b: { lateral: bevel, dy: HEIGHT - CAP }, color: color.clone().multiplyScalar(0.8), colorB: color },
    { a: { lateral: bevel, dy: HEIGHT - CAP }, b: { lateral: bevel, dy: HEIGHT }, color: top },
    { a: { lateral: bevel, dy: HEIGHT }, b: { lateral: outer, dy: HEIGHT }, color: top },
    { a: { lateral: outer, dy: HEIGHT }, b: { lateral: outer, dy: low - 1 }, color },
  ];
  // 左側需要反向以維持面朝外
  return side > 0 ? facets : facets.map(({ a, b, color: c, colorB }) => ({ a: b, b: a, color: colorB ?? c, colorB: c }));
};

const visibleSamples = (track: Track, ribbon: Ribbon, side: 1 | -1, margin: number): boolean[] => {
  const p = { x: 0, y: 0, z: 0 };
  return Array.from({ length: ribbon.count }, (_, i) => {
    const s = i * ribbon.step;
    if (ribbon === track.main && (track.isGapAt(s) || isAtCrossing(track, s))) return false;
    ribbon.pointAt(s, side * (ribbon.hw[i] + ribbon.shoulder), p);
    return !track.isInsideOther(ribbon, p.x, p.y, p.z, margin);
  });
};
