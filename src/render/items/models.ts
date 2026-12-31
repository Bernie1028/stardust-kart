import { Color, Euler, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, ShaderMaterial, Shape, ExtrudeGeometry, Vector3, type BufferGeometry } from 'three';
import type { ItemId, ThemeId } from '../../data/types';
import { ball, box, capsule, cone, cylinder, GeoBuilder, lathe, torus } from '../geometry';
import { rockGeometry } from '../scenery/common';
import { editShader } from '../shading';
import { withGrain } from '../surface';

const glossy = (emissive = 0): MeshPhysicalMaterial =>
  new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, emissive: new Color(1, 1, 1), emissiveIntensity: emissive });

const starShape = (outer: number, inner: number, points = 5): Shape => {
  const shape = new Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return shape.closePath() as Shape;
};

const extrude = (shape: Shape, depth: number, bevel: number): BufferGeometry =>
  new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 }).translate(0, 0, -depth / 2);

const canister = (builder: GeoBuilder, x: number, tilt: number): void => {
  builder.add(lathe([[0.01, -0.5], [0.24, -0.46], [0.27, -0.36], [0.27, 0.22], [0.2, 0.38], [0.1, 0.42], [0.01, 0.42]], 20), '#ff4338', { at: [x, 0, 0], rot: [0, 0, tilt] });
  builder.add(torus(0.275, 0.035), '#ffe14d', { at: [x + Math.sin(tilt) * 0.08, -0.08, 0], rot: [Math.PI / 2, tilt, 0] });
  builder.add(cylinder(0.1, 0.13, 0.16, 14), '#e9edf6', { at: [x - Math.sin(tilt) * 0.48, 0.48, 0], rot: [0, 0, tilt] });
  builder.add(cone(0.16, 0.32, 14), '#ffb02e', { at: [x + Math.sin(tilt) * 0.62, -0.64, 0], rot: [Math.PI, 0, tilt] });
};

const boltShape = (): Shape => {
  const shape = new Shape();
  [[0.12, 0.62], [-0.34, -0.08], [-0.04, -0.08], [-0.16, -0.62], [0.36, 0.14], [0.05, 0.14], [0.3, 0.62]].forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  return shape;
};

type ModelBuilder = () => BufferGeometry;

/** 每種道具的模型。HUD 圖示也由這些模型即時算出，因此畫面與介面永遠一致。 */
const MODELS: Readonly<Record<ItemId, ModelBuilder>> = {
  turbo: () => {
    const b = new GeoBuilder();
    canister(b, 0, 0.25);
    return b.build();
  },
  turbo3: () => {
    const b = new GeoBuilder();
    canister(b, -0.42, 0.3);
    canister(b, 0, 0);
    canister(b, 0.42, -0.3);
    return b.build();
  },
  disc: () => new GeoBuilder()
    .add(lathe([[0.01, -0.13], [0.42, -0.13], [0.58, 0], [0.42, 0.13], [0.01, 0.17]], 28), '#25d08a')
    .add(torus(0.55, 0.075), '#f4fff9', { rot: [Math.PI / 2, 0, 0] }).add(ball(0.18), '#fff27a', { at: [0, 0.13, 0], scale: [1, 0.6, 1] })
    .add(torus(0.32, 0.03), '#0d8f5b', { at: [0, 0.15, 0], rot: [Math.PI / 2, 0, 0] }).build(),
  seeker: () => {
    const b = new GeoBuilder().add(ball(0.34, 20), '#ffc21f', { scale: [0.95, 0.95, 1.35] });
    for (const z of [-0.2, 0.02]) b.add(torus(0.325, 0.05), '#23232f', { at: [0, 0, z], scale: [0.97, 0.97, 1] });
    b.add(cone(0.09, 0.28, 10), '#ff4338', { at: [0, 0, -0.56], rot: [-Math.PI / 2, 0, 0] });
    b.addMirrored(() => ball(0.24, 12), '#d8f4ff', { at: [0.3, 0.3, -0.06], rot: [0, 0, 0.6], scale: [1.25, 0.12, 0.75] });
    b.addMirrored(() => ball(0.12, 12), '#ffffff', { at: [0.14, 0.12, 0.36] });
    b.addMirrored(() => ball(0.06, 10), '#ff2a3a', { at: [0.15, 0.13, 0.45] });
    return b.build();
  },
  slime: () => new GeoBuilder()
    .add(lathe([[0.01, 0.46], [0.18, 0.42], [0.34, 0.24], [0.48, 0.05], [0.7, -0.03], [0.76, -0.1], [0.01, -0.1]], 26), '#a04dff')
    .add(ball(0.14, 12), '#c58bff', { at: [0.52, 0.06, 0.3], scale: [1, 0.7, 1] }).add(ball(0.1, 12), '#c58bff', { at: [-0.5, 0.04, -0.32], scale: [1, 0.7, 1] })
    .addMirrored(() => ball(0.085, 12), '#ffffff', { at: [0.13, 0.26, 0.28] }).addMirrored(() => ball(0.045, 10), '#1a1026', { at: [0.13, 0.26, 0.35] }).build(),
  shield: () => new GeoBuilder()
    .add(ball(0.5, 26), '#5fd8ff').add(torus(0.52, 0.045), '#ffffff', { rot: [0.3, 0.4, 0] })
    .add(ball(0.13, 12), '#ffffff', { at: [-0.2, 0.24, 0.38], scale: [1.3, 0.8, 0.5] }).build(),
  bomb: () => {
    const b = new GeoBuilder().add(ball(0.46, 24), '#2b2f45').add(torus(0.465, 0.05), '#ff4f8b', { rot: [Math.PI / 2, 0, 0] });
    b.add(cylinder(0.12, 0.14, 0.14, 14), '#ffd23e', { at: [0, 0.48, 0] }).add(capsule(0.03, 0.2), '#d9c9a8', { at: [0.05, 0.64, 0], rot: [0, 0, -0.4] }).add(ball(0.09, 10), '#ff9a2b', { at: [0.13, 0.78, 0] });
    b.add(extrude(starShape(0.2, 0.09), 0.02, 0.015), '#ffd23e', { at: [0, 0.12, 0.45], rot: [-0.25, 0, 0] });
    return b.build();
  },
  prism: () => new GeoBuilder().add(extrude(starShape(0.6, 0.3), 0.12, 0.09), '#ffdf3a')
    .addMirrored(() => capsule(0.045, 0.1), '#2a2233', { at: [0.13, 0.06, 0.17] }).add(ball(0.09, 10), '#ffffff', { at: [-0.18, 0.3, 0.14] }).build(),
  emp: () => new GeoBuilder().add(extrude(boltShape(), 0.14, 0.06), '#ffe838').build(),
  comet: () => {
    const b = new GeoBuilder().add(ball(0.34, 20), '#eaf6ff', { at: [0.2, 0.2, 0] });
    for (const [i, r] of [0.3, 0.22, 0.14].entries()) b.add(cone(r, 0.95 - i * 0.12, 16), ['#3aa0ff', '#6fd0ff', '#ffffff'][i], { at: [-0.18, -0.18, i * 0.06], rot: [0, 0, -Math.PI * 0.75 + Math.PI] });
    b.add(ball(0.09, 8), '#ffe14d', { at: [-0.5, 0.35, 0] }).add(ball(0.06, 8), '#ffe14d', { at: [0.45, -0.4, 0] });
    return b.build();
  },
};

export const createItemModel = (id: ItemId): Mesh => {
  const mesh = new Mesh(MODELS[id](), glossy(id === 'prism' || id === 'emp' ? 0 : 0.02));
  mesh.castShadow = true;
  return mesh;
};

export const coinGeometry = (): BufferGeometry => {
  const star = extrude(starShape(0.24, 0.11), 0.17, 0.01);
  return new GeoBuilder().add(cylinder(0.5, 0.5, 0.14, 28), '#ffc928', { rot: [Math.PI / 2, 0, 0] }).add(torus(0.48, 0.07), '#ffe27a').add(star, '#fff0a8').build();
};

export const itemBoxGeometry = (): BufferGeometry => box(1.5, 1.5, 1.5, 0.22, 4);
export const itemBoxCoreGeometry = (): BufferGeometry => extrude(starShape(0.5, 0.22), 0.16, 0.06);

export const createItemBoxMaterial = (): ShaderMaterial => new ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { uTime: { value: 0 } },
  vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
    void main() { vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vV = normalize(-mv.xyz); vP = position + instanceMatrix[3].xyz * 0.15; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP;
    vec3 hue(float h) { return clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
    void main() {
      float rim = pow(max(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0), 1.6);
      vec3 rainbow = hue(vP.y * 0.3 + vP.x * 0.22 + uTime * 0.25);
      float gloss = pow(max(dot(reflect(-vV, normalize(vN)), normalize(vec3(0.4, 0.9, 0.5))), 0.0), 18.0);
      gl_FragColor = vec4(rainbow * (0.35 + rim * 1.5) + gloss * 1.2, 0.3 + rim * 0.62);
    }`,
});

const beachBall = (): BufferGeometry => {
  const b = new GeoBuilder();
  const colors = ['#ff4f5e', '#ffffff', '#ffd23e', '#ffffff', '#27b8d8', '#ffffff'];
  const source = ball(1.5, 24).toNonIndexed();
  const position = source.getAttribute('position');
  b.add(source, '#ffffff');
  const geometry = b.build();
  const color = geometry.getAttribute('color');
  const c = new Color();
  for (let i = 0; i < position.count; i += 3) {
    const x = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3;
    const z = (position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3;
    c.set(colors[Math.floor(((Math.atan2(z, x) / Math.PI + 1) / 2) * 6) % 6]);
    for (let k = 0; k < 3; k++) color.setXYZ(i + k, c.r, c.g, c.b);
  }
  return geometry;
};

const plasmaOrb = (): BufferGeometry =>
  new GeoBuilder().add(ball(1.1, 24), '#ff5cc4').add(torus(1.45, 0.12), '#5cf2ff').add(torus(1.45, 0.12), '#5cf2ff', { rot: [Math.PI / 2, 0, 0] }).build();

const strawBall = (): BufferGeometry =>
  new GeoBuilder().add(ball(1.45, 18), '#dcb556').add(torus(1.46, 0.07), '#8a5f3e').add(torus(1.46, 0.07), '#8a5f3e', { rot: [Math.PI / 2, 0, 0] }).add(torus(1.46, 0.07), '#8a5f3e', { rot: [0, Math.PI / 2, 0] }).build();

/** 在球面上均勻取點，用於尖刺與鉚釘。 */
const onSphere = (count: number, place: (at: Vector3, turn: Euler) => void): void => {
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * 2;
    const a = i * 2.39996;
    const r = Math.sqrt(1 - y * y);
    const at = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    place(at, new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), at)));
  }
};

const seaUrchin = (): BufferGeometry => {
  const builder = new GeoBuilder().add(ball(1.05, 20), '#3a2456');
  onSphere(64, (at, turn) => builder.add(cone(0.1, 0.8, 6), '#8f5cc9', { at: [at.x * 1.32, at.y * 1.32, at.z * 1.32], rot: [turn.x, turn.y, turn.z] }));
  return builder.build();
};

const rivetedBall = (): BufferGeometry => {
  const builder = new GeoBuilder().add(ball(1.42, 26), '#6b625a').add(torus(1.42, 0.12), '#c98a3a').add(torus(1.42, 0.12), '#c98a3a', { rot: [Math.PI / 2, 0, 0] });
  onSphere(40, (at) => builder.add(ball(0.09, 7), '#c98a3a', { at: [at.x * 1.42, at.y * 1.42, at.z * 1.42] }));
  return builder.build();
};

/** 電漿球：核心中央較暗、邊緣發亮以呈現立體感，外環維持自己的青色。 */
const glowByVertexColor = (material: MeshStandardMaterial): void => {
  material.roughness = 0.3;
  editShader(material, 'plasma-orb', (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float orbEdge = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
      float orbRing = step(vColor.r, vColor.g);
      totalEmissiveRadiance += vColor.rgb * mix(0.3 + orbEdge * orbEdge * 2.4, 1.9, orbRing);`);
  });
};

/** 各主題的滾動障礙物。 */
export const createHazardModel = (theme: ThemeId): Group => {
  const geometry: Record<ThemeId, () => BufferGeometry> = {
    coral: beachBall,
    canyon: () => rockGeometry(21, '#a85a36').scale(1.6, 2, 1.6),
    aurora: () => rockGeometry(8, '#eef5ff').scale(1.6, 2.1, 1.6),
    neon: plasmaOrb,
    meadow: strawBall, abyss: seaUrchin, clockwork: rivetedBall,
    orbit: () => rockGeometry(44, '#8d8177').scale(1.6, 2, 1.6),
  };
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: theme === 'coral' ? 0.35 : 0.85 });
  if (theme === 'canyon' || theme === 'aurora' || theme === 'orbit') withGrain(material, 'boulder');
  if (theme === 'meadow') withGrain(material, 'wood');
  if (theme === 'clockwork') Object.assign(material, { roughness: 0.35, metalness: 0.75 });
  if (theme === 'neon') {
    glowByVertexColor(material);
  }
  const mesh = new Mesh(geometry[theme](), material);
  mesh.castShadow = true;
  const group = new Group();
  group.add(mesh);
  return group;
};
