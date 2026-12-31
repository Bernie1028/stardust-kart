import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type Group } from 'three';
import type { Ribbon } from '../../sim/track/Ribbon';
import { withGrain } from '../surface';
import type { Facet } from './strip';

const RAILS = [0.34, 0.74] as const;
const RAIL_HEIGHT = 0.15;
const RAIL_DEPTH = 0.09;
const POST = { width: 0.2, height: 1.2, spacing: 2.6 } as const;

/** 兩道橫桿：正面、頂面與背面，讓柵欄從兩側看都有厚度。 */
export const fenceFacets = (side: 1 | -1, edge: number, color: Color): Facet[] => {
  const [near, far] = [edge * side, (edge + RAIL_DEPTH) * side];
  const shaded = color.clone().multiplyScalar(0.72);
  return RAILS.flatMap((dy): Facet[] => {
    const top = dy + RAIL_HEIGHT;
    const facets: Facet[] = [
      { a: { lateral: near, dy }, b: { lateral: near, dy: top }, color: shaded, colorB: color },
      { a: { lateral: near, dy: top }, b: { lateral: far, dy: top }, color },
      { a: { lateral: far, dy: top }, b: { lateral: far, dy }, color: shaded },
    ];
    return side > 0 ? facets : facets.map(({ a, b, color: c, colorB }) => ({ a: b, b: a, color: colorB ?? c, colorB: c }));
  });
};

/** 等距立柱；頂端略微參差，避免像塑膠圍欄。 */
export const addFencePosts = (group: Group, ribbon: Ribbon, side: 1 | -1, edgeOf: (i: number) => number, visible: (i: number) => boolean, color: Color): void => {
  const matrices: Matrix4[] = [];
  const p = new Vector3();
  const up = new Vector3(0, 1, 0);
  for (let s = 0, n = 0; s < ribbon.length - 1; s += POST.spacing, n++) {
    const i = ribbon.indexAt(s);
    if (!visible(i)) continue;
    ribbon.pointAt(s, side * (edgeOf(i) + RAIL_DEPTH + POST.width / 2), p);
    const lift = Math.sin(n * 12.9) * 0.05;
    matrices.push(new Matrix4().compose(p.clone().setY(p.y + POST.height / 2 - 0.25 + lift), new Quaternion().setFromAxisAngle(up, ribbon.yawAt(s) + Math.sin(n * 7.3) * 0.08), new Vector3(1, 1, 1)));
  }
  if (matrices.length === 0) return;
  const mesh = new InstancedMesh(new BoxGeometry(POST.width, POST.height, POST.width), withGrain(new MeshStandardMaterial({ color, roughness: 0.85 }), 'plank'), matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  group.add(mesh);
};
