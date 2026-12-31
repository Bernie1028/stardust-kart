import { Color, type WebGLProgramParametersWithUniforms } from 'three';

/** 一塊花田的邊長，以及田內每道花色的寬度（公尺）。 */
const FIELD = 64;
const BAND = 5.2;
/** 花色之間的田埂佔比。 */
const PATH = 0.16;
/** 田地離路面的最小距離，以及田界內縮。 */
const ROAD_GAP = 5;
const INSET = 3;
/** 八種雜湊值中，低於此值的田地才種花，其餘為草地。 */
const PLANTED = 5;

export const FLOWER_COLORS = ['#ff86ad', '#fff4f2', '#ffd35c', '#c79bf0', '#ff6f7d', '#ffc4d8'] as const;

export interface FlowerSpot {
  /** FLOWER_COLORS 的索引。 */
  readonly color: number;
}

const fieldKind = (cx: number, cz: number): number => (Math.imul(cx, 73) ^ Math.imul(cz, 179)) & 7;
const within = (v: number, size: number): number => v - Math.floor(v / size) * size;

/** 此處種的花；草地、田埂與路邊為 null。須與下方著色器的規則一致。 */
export const flowerAt = (x: number, z: number, edge: number): FlowerSpot | null => {
  if (edge < ROAD_GAP) return null;
  const kind = fieldKind(Math.floor(x / FIELD), Math.floor(z / FIELD));
  if (kind >= PLANTED) return null;
  const [u, v] = [within(x, FIELD), within(z, FIELD)];
  if (Math.min(u, v, FIELD - u, FIELD - v) < INSET) return null;
  const along = kind % 2 ? x : z;
  if (within(along, BAND) / BAND < PATH) return null;
  return { color: within(Math.floor(along / BAND) + kind, FLOWER_COLORS.length) };
};

/** 遠處的花田直接畫在地形上，近處再種上立體花朵。 */
export const applyFlowerFields = (shader: WebGLProgramParametersWithUniforms): void => {
  shader.uniforms.uFlowers = { value: FLOWER_COLORS.map((c) => new Color(c)) };
  shader.vertexShader = `attribute float aEdge; varying float vEdge;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n      vEdge = aEdge;');
  shader.fragmentShader = `uniform vec3 uFlowers[${FLOWER_COLORS.length}]; varying float vEdge;\n${shader.fragmentShader}`.replace('#include <alphamap_fragment>', `
      vec2 fieldAt = vGroundWorld.xz / ${FIELD.toFixed(1)};
      ivec2 fieldCell = ivec2(floor(fieldAt));
      int fieldKind = ((fieldCell.x * 73) ^ (fieldCell.y * 179)) & 7;
      vec2 inField = fract(fieldAt) * ${FIELD.toFixed(1)};
      float border = min(min(inField.x, inField.y), min(${FIELD.toFixed(1)} - inField.x, ${FIELD.toFixed(1)} - inField.y));
      float planted = smoothstep(${(INSET - 0.4).toFixed(1)}, ${(INSET + 0.4).toFixed(1)}, border) * smoothstep(${(ROAD_GAP - 1).toFixed(1)}, ${(ROAD_GAP + 1).toFixed(1)}, vEdge);
      if (fieldKind < ${PLANTED} && planted > 0.0) {
        float along = ((fieldKind & 1) == 1 ? vGroundWorld.x : vGroundWorld.z) / ${BAND.toFixed(2)};
        float soft = clamp(fwidth(along), 0.02, 0.5);
        float inBand = fract(along);
        float bloomMask = smoothstep(${PATH.toFixed(2)} - soft, ${PATH.toFixed(2)} + soft, inBand) * smoothstep(1.0 + soft, 1.0 - soft, inBand);
        int hue = int(mod(floor(along) + float(fieldKind), ${FLOWER_COLORS.length.toFixed(1)}));
        // 花叢間露出綠葉；遠處混成均勻的色帶
        float clump = texture2D(normalMap, vGroundWorld.xz * 0.21).a * 0.6 + texture2D(normalMap, vGroundWorld.xz * 0.67).a * 0.4;
        float petalsHere = mix(smoothstep(0.36, 0.56, clump), 0.78, smoothstep(0.02, 0.2, fwidth(vGroundWorld.x)));
        diffuseColor.rgb = mix(diffuseColor.rgb, uFlowers[hue] * (0.72 + clump * 0.4), bloomMask * petalsHere * planted);
      }
      #include <alphamap_fragment>`);
};
