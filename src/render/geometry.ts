import {
  BufferAttribute, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, Euler, ExtrudeGeometry,
  LatheGeometry, Matrix4, Object3D, Quaternion, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3, InstancedMesh,
  ShaderMaterial, Texture, type Material, type Mesh,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

type Vec3 = readonly [number, number, number];

export interface Placed {
  readonly at?: Vec3;
  readonly rot?: Vec3;
  readonly scale?: Vec3 | number;
}

const toMatrix = ({ at = [0, 0, 0], rot = [0, 0, 0], scale = 1 }: Placed): Matrix4 => {
  const s = typeof scale === 'number' ? new Vector3(scale, scale, scale) : new Vector3(...scale);
  return new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...rot)), s);
};

/**
 * 把多個帶顏色的基本形狀合併成單一幾何，減少 draw call。
 * 程式化模型（車輛、角色、場景物件）都用它組裝。
 */
export class GeoBuilder {
  private readonly parts: BufferGeometry[] = [];

  add(geometry: BufferGeometry, color: string | Color, placed: Placed = {}): this {
    const part = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    part.applyMatrix4(toMatrix(placed));
    for (const name of Object.keys(part.attributes)) {
      if (name !== 'position' && name !== 'normal') part.deleteAttribute(name);
    }
    part.morphAttributes = {};
    const c = new Color(color);
    const count = part.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) c.toArray(colors, i * 3);
    part.setAttribute('color', new BufferAttribute(colors, 3));
    this.parts.push(part);
    geometry.dispose();
    return this;
  }

  /** 左右對稱各加一份（以 x 軸鏡射位置與 y、z 旋轉）。 */
  addMirrored(make: () => BufferGeometry, color: string | Color, placed: Placed): this {
    const [x, y, z] = placed.at ?? [0, 0, 0];
    const [rx, ry, rz] = placed.rot ?? [0, 0, 0];
    this.add(make(), color, placed);
    return this.add(make(), color, { ...placed, at: [-x, y, z], rot: [rx, -ry, -rz] });
  }

  get isEmpty(): boolean {
    return this.parts.length === 0;
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.parts, false);
    if (!merged) throw new Error('GeoBuilder: 幾何合併失敗');
    this.parts.forEach((p) => p.dispose());
    merged.computeBoundingSphere();
    return merged;
  }
}

/** 依高度與朝向烘焙環境遮蔽：越低、越朝下越暗。不增加每幀成本。 */
export const bakeOcclusion = (geometry: BufferGeometry, low: number, high: number, darkest: number): BufferGeometry => {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const color = geometry.getAttribute('color') as BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const height = Math.min(1, Math.max(0, (position.getY(i) - low) / (high - low)));
    const facing = 0.5 + 0.5 * normal.getY(i);
    const light = darkest + (1 - darkest) * (0.6 * height + 0.4 * facing);
    color.setXYZ(i, color.getX(i) * light, color.getY(i) * light, color.getZ(i) * light);
  }
  return geometry;
};

export const box = (w: number, h: number, d: number, radius = 0.05, segments = 2): BufferGeometry =>
  new RoundedBoxGeometry(w, h, d, segments, Math.min(radius, w / 2.01, h / 2.01, d / 2.01));
export const ball = (r: number, detail = 16): BufferGeometry => new SphereGeometry(r, detail, Math.round(detail * 0.75));
export const cylinder = (top: number, bottom: number, height: number, sides = 14): BufferGeometry =>
  new CylinderGeometry(top, bottom, height, sides);
export const cone = (r: number, height: number, sides = 12): BufferGeometry => new ConeGeometry(r, height, sides);
export const capsule = (r: number, length: number): BufferGeometry => new CapsuleGeometry(r, length, 6, 12);
export const torus = (r: number, tube: number, arc = Math.PI * 2): BufferGeometry => new TorusGeometry(r, tube, 10, 24, arc);
/** 小零件用的低面數圓環。 */
export const ring = (r: number, tube: number): BufferGeometry => new TorusGeometry(r, tube, 5, 12);
export const lathe = (points: readonly (readonly [number, number])[], segments = 20): BufferGeometry =>
  new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), segments);

/** 由側面輪廓（z, y）擠出成車身，中心對齊 x = 0，邊緣帶圓角。 */
export const profile = (points: readonly (readonly [number, number])[], width: number, bevel: number): BufferGeometry => {
  const shape = new Shape(points.map(([z, y]) => new Vector2(z, y)));
  const depth = Math.max(0.01, width - bevel * 2);
  const geometry = new ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 8,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateY(-Math.PI / 2);
  return geometry;
};

/** 釋放材質與它引用的所有貼圖（含自訂著色器的 uniform）。 */
const disposeMaterial = (material: Material): void => {
  const uniforms = material instanceof ShaderMaterial ? Object.values(material.uniforms).map((u): unknown => u.value) : [];
  for (const value of [...Object.values(material), ...uniforms]) if (value instanceof Texture) value.dispose();
  material.dispose();
};

/** 釋放整個場景樹的 GPU 資源。貼圖重複釋放無害；仍被使用時會自動重新上傳。 */
export const disposeTree = (root: Object3D): void => {
  root.traverse((node) => {
    const { geometry, material, customDepthMaterial } = node as Partial<Mesh>;
    geometry?.dispose();
    for (const m of [material ?? []].flat()) disposeMaterial(m);
    customDepthMaterial?.dispose();
    if (node instanceof InstancedMesh) node.dispose();
  });
};
