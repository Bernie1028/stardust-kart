import { Color, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import { Rng } from '../../core/Rng';
import type { RoadField } from '../environment/RoadField';
import { luminance } from '../glow';
import { createSignAtlas, SIGN_COUNT } from '../textures';
import type { SceneryContext } from './scatter';

/** 大樓；w、d 為底座寬度，wallTop 為底座牆面的高度，top 為最高的樓頂。 */
export interface Building {
  readonly x: number;
  readonly z: number;
  readonly w: number;
  readonly d: number;
  readonly top: number;
  readonly wallTop: number;
}

export interface SignSpot {
  readonly center: Vector3;
  /** 招牌正面的方向，與車流方向大致平行。 */
  readonly normal: Vector3;
}

export const SIGN_WIDTH = 4.5;
export const SIGN_HEIGHT = 15;
/** 招牌外緣與任何一條路至少相隔的距離。 */
export const SIGN_CLEARANCE = 5;
const MAX_SIGNS = 46;
/** 招牌之間至少相隔的距離，避免相鄰大樓的招牌交疊。 */
const SIGN_SPACING = 6;
/** 只掛在玩家看得清楚的樓上。 */
const MAX_DISTANCE = 55;
const WALL_GAP = 0.4;
/** 牆面與車流方向的夾角餘弦超過此值時，招牌改貼在牆上，否則只看得到側邊。 */
const FACING = 0.6;
const COLORS = ['#ff3fb4', '#33e6ff', '#ffc23e', '#ff5a4d', '#9b5bff', '#4dffb0'];
const FACES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** 最近一段路的行進方向與牆面方向的內積；負值代表牆面正對來車。 */
const facingOf = ({ samples }: RoadField, x: number, z: number, ox: number, oz: number): number => {
  let best = Infinity;
  let facing = 0;
  for (const s of samples) {
    const d = (s.x - x) ** 2 + (s.z - z) ** 2;
    if (d >= best) continue;
    best = d;
    facing = s.tx * ox + s.tz * oz;
  }
  return facing;
};

/**
 * 選出離路最近、來車看得見的牆面掛直式招牌：牆與路平行時垂直伸出，牆正對來車時貼在牆上。
 * 離路太近、太遠或樓不夠高則不掛。
 */
export const signSpot = (field: RoadField, { x, z, w, d, wallTop }: Building): SignSpot | null => {
  const query = { edge: 0, height: 0 };
  let best: { spot: SignSpot; edge: number } | null = null;
  for (const [ox, oz] of FACES) {
    const reach = (ox ? w : d) / 2 + WALL_GAP + SIGN_WIDTH;
    const { edge, height } = field.query(x + ox * reach, z + oz * reach, true, query);
    const y = height + 4 + SIGN_HEIGHT / 2;
    if (edge < SIGN_CLEARANCE || edge > MAX_DISTANCE || y + SIGN_HEIGHT / 2 > wallTop || (best && best.edge <= edge)) continue;
    const facing = facingOf(field, x, z, ox, oz);
    if (facing > FACING) continue;
    const flush = facing < -FACING;
    const middle = flush ? (ox ? w : d) / 2 + WALL_GAP : reach - SIGN_WIDTH / 2;
    best = { edge, spot: { center: new Vector3(x + ox * middle, y, z + oz * middle), normal: flush ? new Vector3(ox, 0, oz) : new Vector3(oz, 0, ox) } };
  }
  return best?.spot ?? null;
};

const VERTEX = /* glsl */ `
attribute float aSign; attribute float aSeed;
varying vec2 vUv; varying float vSign; varying float vSeed; varying vec3 vTint;
#include <fog_pars_vertex>
void main() {
  vUv = uv; vSign = aSign; vSeed = aSeed; vTint = instanceColor.rgb;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAGMENT = /* glsl */ `
uniform float uTime; uniform sampler2D uAtlas;
varying vec2 vUv; varying float vSign; varying float vSeed; varying vec3 vTint;
#include <fog_pars_fragment>
void main() {
  vec4 ink = texture2D(uAtlas, vec2((vSign + vUv.x) / ${SIGN_COUNT.toFixed(1)}, vUv.y));
  vec2 border = min(vUv, 1.0 - vUv) * vec2(${SIGN_WIDTH.toFixed(1)}, ${SIGN_HEIGHT.toFixed(1)});
  float edge = min(border.x, border.y);
  float frame = smoothstep(0.1, 0.16, edge) * smoothstep(0.34, 0.26, edge);
  // 少數招牌像接觸不良般偶爾閃一下
  float beat = fract(uTime * 0.19 + vSeed);
  float flicker = vSeed > 0.75 && beat < 0.06 ? 0.45 : 1.0;
  vec3 color = vTint * 0.1 + (vTint * (frame + ink.g * 0.45) + mix(vTint, vec3(1.3), 0.45) * ink.r) * flicker;
  gl_FragColor = vec4(color, 1.0);
  #include <fog_fragment>
}`;

/** 每棟樓最多一面，並略過與其他招牌太靠近的。 */
export const signSpots = (field: RoadField, buildings: readonly Building[]): SignSpot[] => {
  const spots: SignSpot[] = [];
  for (const building of buildings) {
    const spot = signSpot(field, building);
    if (spot && spots.every((other) => other.center.distanceTo(spot.center) > SIGN_SPACING)) spots.push(spot);
  }
  return spots;
};

/** 樓側的直式霓虹招牌；全部只用一次繪製呼叫。 */
export const addSigns = (ctx: SceneryContext, buildings: readonly Building[]): ((time: number) => void) => {
  const rng = new Rng(31);
  const limit = Math.round(MAX_SIGNS * Math.max(0.5, ctx.quality.density));
  const spots = signSpots(ctx.field, rng.shuffled(buildings)).slice(0, limit);
  const geometry = new PlaneGeometry(SIGN_WIDTH, SIGN_HEIGHT);
  const material = new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true,
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 }, uAtlas: { value: null } }]),
  });
  material.uniforms.uAtlas.value = createSignAtlas();
  // 正反兩面各一片，文字從哪個方向看都不會左右顛倒
  const mesh = new InstancedMesh(geometry, material, spots.length * 2);
  const signs = new Float32Array(spots.length * 2);
  const seeds = new Float32Array(spots.length * 2);
  spots.forEach(({ center, normal }, i) => {
    const tint = new Color(COLORS[i % COLORS.length]);
    tint.multiplyScalar(1.15 / Math.max(luminance(tint), 0.25));
    const seed = rng.next();
    for (const side of [0, 1]) {
      const yaw = Math.atan2(normal.x, normal.z) + side * Math.PI;
      const at = center.clone().add(new Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(0.12));
      mesh.setMatrixAt(i * 2 + side, new Matrix4().compose(at, new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(1, 1, 1)));
      mesh.setColorAt(i * 2 + side, tint);
      signs[i * 2 + side] = i % SIGN_COUNT;
      seeds[i * 2 + side] = seed;
    }
  });
  geometry.setAttribute('aSign', new InstancedBufferAttribute(signs, 1));
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 1));
  mesh.computeBoundingSphere();
  ctx.group.add(mesh);
  return (time) => {
    material.uniforms.uTime.value = time;
  };
};
