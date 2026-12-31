import { BufferAttribute, BufferGeometry, Color } from 'three';
import type { Ribbon } from '../../sim/track/Ribbon';
import type { Join } from './junction';

export interface ProfilePoint {
  readonly lateral: number;
  /** 相對於路面的高度。 */
  readonly dy: number;
}

/** 橫斷面上的一個面；由左到右給點時法線朝上。 */
export interface Facet {
  readonly a: ProfilePoint;
  readonly b: ProfilePoint;
  readonly color?: Color;
  /** b 端顏色；與 color 不同時形成漸層。 */
  readonly colorB?: Color;
  /** 接合處不裁切（例如橋面底部）。 */
  readonly solid?: boolean;
}

export interface StripOptions {
  readonly ribbon: Ribbon;
  /** 回傳 null 代表略過 i 到 i+1 這一段。 */
  readonly section: (index: number) => readonly Facet[] | null;
  /** 貼圖沿行進方向每幾公尺重複。 */
  readonly repeat?: number;
  /** 每個頂點在相接道路上的位置，供接合處裁切。 */
  readonly join?: (index: number, lateral: number) => Join;
}

const APART: Join = [0, -1, 0];

const WHITE = new Color(1, 1, 1);

/** 沿 Ribbon 擠出橫斷面。每個面有獨立頂點，因此斷面為硬邊、沿線方向為平滑。 */
export const buildStrip = ({ ribbon, section, repeat = 12, join }: StripOptions): BufferGeometry | null => {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const color: number[] = [];
  const joins: number[] = [];
  const index: number[] = [];
  const segments = ribbon.closed ? ribbon.count : ribbon.count - 1;
  // 讓貼圖在封閉賽道的接縫處剛好重複整數次
  const repeats = Math.max(1, Math.round(ribbon.length / repeat));
  const vPerSample = (repeats * ribbon.step) / ribbon.length;

  const pushVertex = (i: number, p: ProfilePoint, u: number, v: number, c: Color, solid = false): void => {
    position.push(
      ribbon.px[i] - ribbon.tz[i] * p.lateral,
      ribbon.py[i] + ribbon.bank[i] * p.lateral + p.dy,
      ribbon.pz[i] + ribbon.tx[i] * p.lateral,
    );
    uv.push(u, v);
    color.push(c.r, c.g, c.b);
    if (join) joins.push(...(solid ? APART : join(i, p.lateral)));
  };

  for (let i = 0; i < segments; i++) {
    const next = ribbon.wrapIndex(i + 1);
    const near = section(i);
    if (!near) continue;
    const far = section(next) ?? near;
    near.forEach((facet, f) => {
      const other = far[f] ?? facet;
      const c = facet.color ?? WHITE;
      const base = position.length / 3;
      pushVertex(i, facet.a, 0, i * vPerSample, c, facet.solid);
      const cb = facet.colorB ?? c;
      pushVertex(i, facet.b, 1, i * vPerSample, cb, facet.solid);
      pushVertex(next, other.b, 1, (i + 1) * vPerSample, cb, facet.solid);
      pushVertex(next, other.a, 0, (i + 1) * vPerSample, c, facet.solid);
      const [nx, ny, nz] = facetNormal(ribbon, i, facet);
      const [mx, my, mz] = facetNormal(ribbon, next, other);
      normal.push(nx, ny, nz, nx, ny, nz, mx, my, mz, mx, my, mz);
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
  }
  if (index.length === 0) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
  if (join) geometry.setAttribute('aJoin', new BufferAttribute(new Float32Array(joins), 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
};

const facetNormal = (ribbon: Ribbon, i: number, { a, b }: Facet): readonly [number, number, number] => {
  const dl = b.lateral - a.lateral;
  const dy = b.dy - a.dy + ribbon.bank[i] * dl;
  const len = Math.hypot(dl, dy) || 1;
  // 斷面平面內與 (dl, dy) 垂直的方向：橫向 -dy、垂直 dl
  const lateral = -dy / len;
  return [-ribbon.tz[i] * lateral, dl / len, ribbon.tx[i] * lateral];
};
