import {
  AdditiveBlending, Color, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, InstancedMesh, Matrix4, Mesh, Quaternion, ShaderMaterial, Shape, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry,
} from 'three';
import { Rng } from '../../core/Rng';
import { ball, capsule, GeoBuilder } from '../geometry';
import type { Building } from './neonSigns';
import type { SceneryContext } from './scatter';

export const HOLOGRAMS = 8;
export const HOLOGRAM_SIZE = 13;
/** 全息投影離路的範圍：夠遠不擋視線，夠近看得清楚。 */
export const HOLOGRAM_EDGE = [28, 75] as const;
export const HOLOGRAM_SPACING = 95;
export const BEAMS = 9;
const BEAM_LENGTH = 230;
export const BEAM_EDGE = [45, 170] as const;
const BEAM_SPACING = 90;
const BEAM_COLORS = ['#8fdcff', '#ff9be0', '#b9a2ff'];
/** 低畫質減少數量，但仍保留一半維持夜景氣氛。 */
const scaled = (count: number, { quality }: SceneryContext): number => Math.round(count * Math.max(0.5, quality.density));
const UP = new Vector3(0, 1, 0);

/** 從樓群中挑出離路適中、彼此分散的樓頂。 */
export const pickRoofs = (ctx: Pick<SceneryContext, 'field'>, buildings: readonly Building[], count: number, [near, far]: readonly [number, number], spacing: number, rng: Rng): { roof: Vector3; road: number }[] => {
  const chosen: { roof: Vector3; road: number }[] = [];
  const query = { edge: 0, height: 0 };
  for (const b of rng.shuffled(buildings)) {
    if (chosen.length === count) break;
    const { edge, height } = ctx.field.query(b.x, b.z, true, query);
    if (edge < near || edge > far) continue;
    const roof = new Vector3(b.x, b.top, b.z);
    if (chosen.every((other) => Math.hypot(other.roof.x - b.x, other.roof.z - b.z) > spacing)) chosen.push({ roof, road: height });
  }
  return chosen;
};

const starGeometry = (): BufferGeometry => {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.42 : 1;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
  geometry.translate(0, 0, -0.15);
  return new GeoBuilder().add(geometry, '#ffffff').build();
};

const planetGeometry = (): BufferGeometry =>
  new GeoBuilder().add(new SphereGeometry(0.62, 32, 20), '#ffffff').add(new TorusGeometry(1, 0.06, 8, 64), '#ffffff', { rot: [1.25, 0.25, 0] }).build();

/** 兔子頭像，呼應遊戲的主角。 */
const rabbitGeometry = (): BufferGeometry =>
  new GeoBuilder().add(ball(0.6, 28), '#ffffff', { at: [0, -0.3, 0] })
    .addMirrored(() => capsule(0.15, 0.6), '#ffffff', { at: [0.25, 0.6, 0], rot: [0, 0, -0.16] })
    .addMirrored(() => ball(0.09, 12), '#ffffff', { at: [0.22, -0.2, 0.56] }).add(ball(0.07, 12), '#ffffff', { at: [0, -0.38, 0.62] }).build();

/** 全息投影：掃描線、邊緣發亮、底部漸淡，並偶爾有訊號雜訊。 */
const createHologramMaterial = (color: string): ShaderMaterial => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uColor: { value: new Color(color) } },
  vertexShader: /* glsl */ `
    uniform float uTime; varying vec3 vNormalView; varying vec3 vView; varying float vHeight;
    void main() {
      vec3 p = position;
      float glitch = step(0.985, fract(sin(floor(uTime * 9.0) * 12.9) * 437.5));
      p.x += glitch * 0.12 * sin(p.y * 24.0);
      vHeight = position.y;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vNormalView = normalize(normalMatrix * normal); vView = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime; uniform vec3 uColor; varying vec3 vNormalView; varying vec3 vView; varying float vHeight;
    void main() {
      float rim = pow(clamp(1.0 - abs(dot(normalize(vNormalView), normalize(vView))), 0.0, 1.0), 1.8);
      float scan = 0.62 + 0.38 * sin(vHeight * 70.0 - uTime * 5.0);
      float sweep = smoothstep(0.12, 0.0, abs(fract(uTime * 0.16) * 2.8 - 1.4 - vHeight));
      gl_FragColor = vec4(uColor * (0.34 + rim * 1.7 + sweep * 0.6) * scan, 1.0);
    }`,
});

/** 由下往上漸淡、邊緣柔和的光束；高度方向為局部 y。 */
const createBeamMaterial = (strength: number): ShaderMaterial => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
  uniforms: { uStrength: { value: strength } },
  vertexShader: /* glsl */ `
    varying float vAlong; varying vec3 vNormalView; varying vec3 vView; varying vec3 vTint;
    void main() {
      mat4 local = modelViewMatrix * instanceMatrix;
      vAlong = uv.y; vTint = instanceColor.rgb;
      vec4 mv = local * vec4(position, 1.0);
      vNormalView = normalize(mat3(local) * normal); vView = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uStrength; varying float vAlong; varying vec3 vNormalView; varying vec3 vView; varying vec3 vTint;
    void main() {
      float core = pow(clamp(abs(dot(normalize(vNormalView), normalize(vView))), 0.0, 1.0), 2.5);
      gl_FragColor = vec4(vTint * core * pow(max(1.0 - vAlong, 0.0), 1.6) * uStrength, 1.0);
    }`,
});

/** 樓頂投射出的巨大全息圖案，緩慢旋轉。 */
export const addHolograms = (ctx: SceneryContext, buildings: readonly Building[]): ((time: number) => void) => {
  const roofs = pickRoofs(ctx, buildings, scaled(HOLOGRAMS, ctx), HOLOGRAM_EDGE, HOLOGRAM_SPACING, new Rng(7));
  const kinds = [[rabbitGeometry(), '#ff5cc0'], [starGeometry(), '#4de6ff'], [planetGeometry(), '#a878ff']] as const;
  const materials = kinds.map(([, color]) => createHologramMaterial(color));
  const base = new CylinderGeometry(HOLOGRAM_SIZE * 0.75, 1.2, 1, 24, 1, true);
  const cones = new InstancedMesh(base, createBeamMaterial(0.3), roofs.length);
  const figures = roofs.map(({ roof, road }, i) => {
    const kind = i % kinds.length;
    const height = Math.max(roof.y + HOLOGRAM_SIZE + 3, road + HOLOGRAM_SIZE + 6);
    const figure = new Mesh(kinds[kind][0], materials[kind]);
    figure.position.set(roof.x, height, roof.z);
    figure.scale.setScalar(HOLOGRAM_SIZE);
    ctx.group.add(figure);
    const rise = height - HOLOGRAM_SIZE * 0.6 - roof.y;
    cones.setMatrixAt(i, new Matrix4().compose(new Vector3(roof.x, roof.y + rise / 2, roof.z), new Quaternion(), new Vector3(1, rise, 1)));
    cones.setColorAt(i, new Color(kinds[kind][1]));
    return figure;
  });
  cones.computeBoundingSphere();
  ctx.group.add(cones);
  return (time) => {
    materials.forEach((material) => { material.uniforms.uTime.value = time; });
    figures.forEach((figure, i) => { figure.rotation.y = time * 0.35 + i * 1.7; });
  };
};

/** 樓頂探照燈往夜空掃動；傾角固定朝上，不會掃過賽道。 */
export const addSearchlights = (ctx: SceneryContext, buildings: readonly Building[]): ((time: number) => void) => {
  const rng = new Rng(19);
  const roofs = pickRoofs(ctx, buildings, scaled(BEAMS, ctx), BEAM_EDGE, BEAM_SPACING, rng);
  const geometry = new ConeGeometry(11, BEAM_LENGTH, 20, 1, true);
  // 尖端移到原點、往 +y 展開，uv.y 由燈座往外遞增
  geometry.rotateX(Math.PI);
  geometry.translate(0, BEAM_LENGTH / 2, 0);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  const mesh = new InstancedMesh(geometry, createBeamMaterial(0.5), roofs.length);
  mesh.frustumCulled = false;
  const beams = roofs.map(({ roof }, i) => {
    mesh.setColorAt(i, new Color(BEAM_COLORS[i % BEAM_COLORS.length]));
    return { roof, phase: rng.range(0, Math.PI * 2), speed: rng.range(0.14, 0.26) * (i % 2 ? 1 : -1), lean: rng.range(0.22, 0.42) };
  });
  ctx.group.add(mesh);
  const matrix = new Matrix4();
  const direction = new Vector3();
  const rotation = new Quaternion();
  const one = new Vector3(1, 1, 1);
  return (time) => {
    beams.forEach(({ roof, phase, speed, lean }, i) => {
      const turn = phase + time * speed;
      direction.set(Math.cos(turn) * Math.sin(lean), Math.cos(lean), Math.sin(turn) * Math.sin(lean));
      mesh.setMatrixAt(i, matrix.compose(roof, rotation.setFromUnitVectors(UP, direction), one));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
};
