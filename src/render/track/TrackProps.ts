import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, NearestFilter, PlaneGeometry, Quaternion, RepeatWrapping, ShaderMaterial, SRGBColorSpace, Vector3,
} from 'three';
import { Rng } from '../../core/Rng';
import type { ThemeDef } from '../../data/types';
import type { Ribbon } from '../../sim/track/Ribbon';
import { PAD_HALF_LENGTH, PAD_HALF_WIDTH, type Ramp, type Track } from '../../sim/track/Track';
import { box, capsule, ball, cylinder, GeoBuilder } from '../geometry';
import { createBannerTexture, createChevronTexture } from '../textures';
import { glowing, NEON } from '../glow';
import { withGrain } from '../surface';

const SIGN_CURVATURE = 0.021;
const SIGN_SPACING = 7;
const RAMP_SEGMENTS = 10;
const FAN_ROWS = 4;
const FAN_COLUMNS = 22;
const UP = new Vector3(0, 1, 0);

/** 賽道上的功能性物件：加速帶、跳台、起點拱門、轉彎指示與觀眾席。 */
export class TrackProps {
  readonly group = new Group();
  /** 貼在路面上的加速帶，須跟著翻滾路段彎曲。 */
  readonly pads = new Group();
  private readonly padMaterial: ShaderMaterial;
  private readonly fans: InstancedMesh;
  private readonly fanBase: { position: Vector3; rotation: Quaternion; phase: number }[] = [];
  private readonly scratch = new Matrix4();

  constructor(private readonly track: Track, private readonly theme: ThemeDef) {
    this.padMaterial = createPadMaterial();
    this.group.add(this.pads);
    track.pads.forEach((pad) => this.pads.add(new Mesh(patchGeometry(pad.ribbon, pad.s - PAD_HALF_LENGTH, PAD_HALF_LENGTH * 2, pad.lateral, PAD_HALF_WIDTH, () => 0.06), this.padMaterial)));
    track.ramps.forEach((ramp) => this.group.add(createRamp(ramp, theme)));
    this.addStartLine();
    this.addGate();
    this.addSigns();
    this.fans = this.addGrandstand();
    this.addGapEdges();
  }

  update(time: number): void {
    this.padMaterial.uniforms.uTime.value = time;
    const scale = new Vector3(1, 1, 1);
    const p = new Vector3();
    this.fanBase.forEach((fan, i) => {
      p.copy(fan.position);
      p.y += Math.abs(Math.sin(time * 5 + fan.phase)) * 0.35;
      this.fans.setMatrixAt(i, this.scratch.compose(p, fan.rotation, scale));
    });
    this.fans.instanceMatrix.needsUpdate = true;
  }

  private addStartLine(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 4;
    const ctx = canvas.getContext('2d')!;
    for (let x = 0; x < 16; x++) {
      for (let y = 0; y < 4; y++) {
        ctx.fillStyle = (x + y) % 2 ? '#f7f7f7' : '#181820';
        ctx.fillRect(x, y, 1, 1);
      }
    }
    const texture = new CanvasTexture(canvas);
    texture.magFilter = NearestFilter;
    texture.colorSpace = SRGBColorSpace;
    const { main } = this.track;
    const mesh = new Mesh(patchGeometry(main, -1.2, 4, 0, main.hw[0], () => 0.05), withGrain(new MeshStandardMaterial({ map: texture, roughness: 0.7 }), 'asphalt'));
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private addGate(): void {
    const { main } = this.track;
    const half = main.hw[0] + main.shoulder + 0.9;
    const accent = this.theme.wallAccent;
    const frame = new GeoBuilder();
    for (const side of [-1, 1]) {
      frame.add(box(1.1, 8.4, 1.1, 0.2), '#f4f6fb', { at: [side * half, 4.1, 0] });
      frame.add(box(1.5, 1.2, 1.5, 0.2), accent, { at: [side * half, 0.5, 0] });
      frame.add(box(1.4, 0.5, 1.4, 0.15), accent, { at: [side * half, 8.4, 0] });
    }
    frame.add(box(half * 2, 0.35, 0.9, 0.1), accent, { at: [0, 8.35, 0] }).add(box(half * 2, 0.35, 0.9, 0.1), accent, { at: [0, 5.9, 0] });
    const gate = new Group();
    const structure = new Mesh(frame.build(), withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), 'concrete'));
    structure.castShadow = true;
    const banner = createBannerTexture('STARDUST  KART', '#23264a', '#ffd84d');
    const material = new MeshStandardMaterial({ map: banner, emissiveMap: banner, emissive: new Color(1, 1, 1), emissiveIntensity: 0.45, roughness: 0.6 });
    const front = new Mesh(new PlaneGeometry(half * 2 - 1.4, 2.1), material);
    front.position.set(0, 7.12, 0.2);
    const back = front.clone();
    back.position.z = -0.2;
    back.rotation.y = Math.PI;
    gate.add(structure, front, back);
    gate.position.set(main.px[0], main.py[0], main.pz[0]);
    gate.rotation.y = Math.atan2(main.tx[0], main.tz[0]);
    this.group.add(gate);
  }

  private addSigns(): void {
    const transforms: { left: Matrix4[]; right: Matrix4[] } = { left: [], right: [] };
    for (const ribbon of this.track.ribbons) {
      for (let i = 0; i < ribbon.count; i += SIGN_SPACING) {
        const k = ribbon.curvature[i];
        if (Math.abs(k) < SIGN_CURVATURE) continue;
        const lateral = -Math.sign(k) * (ribbon.hw[i] + ribbon.shoulder + 1.1);
        const p = new Vector3();
        ribbon.pointAt(i * ribbon.step, lateral, p);
        if (this.track.isInsideOther(ribbon, p.x, p.y, p.z, -2)) continue;
        // 面向來車，並略朝賽道內側傾斜
        const facing = Math.atan2(-ribbon.tx[i], -ribbon.tz[i]) + Math.sign(k) * 0.45;
        p.y += 1.7;
        const m = new Matrix4().compose(p, new Quaternion().setFromAxisAngle(UP, facing), new Vector3(1, 1, 1));
        (k > 0 ? transforms.right : transforms.left).push(m);
      }
    }
    const texture = createChevronTexture('#1d2138', this.theme.id === 'neon' ? '#5cf2ff' : '#ffd23e');
    const material = new MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: new Color(1, 1, 1), emissiveIntensity: this.theme.id === 'neon' ? 2 : 0.5, side: DoubleSide });
    for (const [name, list] of Object.entries(transforms)) {
      if (list.length === 0) continue;
      const geometry = new PlaneGeometry(3.4, 1.7);
      if (name === 'left') {
        const uv = geometry.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      }
      const mesh = new InstancedMesh(geometry, material, list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = true;
      this.group.add(mesh);
    }
  }

  /** 起點旁的觀眾席，觀眾會隨比賽跳動。 */
  private addGrandstand(): InstancedMesh {
    const { main } = this.track;
    const rng = new Rng(9);
    const yaw = Math.atan2(main.tx[0], main.tz[0]);
    const rotation = new Quaternion().setFromAxisAngle(UP, yaw + Math.PI / 2);
    const center = new Vector3();
    main.pointAt(26, main.hw[0] + main.shoulder + 7.5, center);
    const stand = new GeoBuilder();
    const width = FAN_COLUMNS * 1.05 + 1;
    for (let row = 0; row < FAN_ROWS; row++) {
      stand.add(box(width, 0.9 + row * 0.8, 1.5, 0.08), row % 2 ? '#e9ecf6' : this.theme.wallAccent, { at: [0, row * 0.4 - 0.2, row * 1.5] });
    }
    for (const x of [-width / 2, 0, width / 2]) stand.add(cylinder(0.12, 0.12, 8), '#f4f6fb', { at: [x, 3.4, FAN_ROWS * 1.5] });
    stand.add(box(width + 1.5, 0.2, 8, 0.08), this.theme.curbA, { at: [0, 7.3, 2.6], rot: [0.12, 0, 0] });
    stand.add(box(width + 2, 6, 7.5, 0.1), this.theme.cliff, { at: [0, -3.4, 2.6] });
    const structure = new Mesh(stand.build(), withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), 'concrete'));
    structure.castShadow = true;
    structure.receiveShadow = true;
    // 局部 -z 面向賽道
    structure.position.copy(center);
    structure.quaternion.copy(new Quaternion().setFromAxisAngle(UP, yaw - Math.PI / 2));
    this.group.add(structure);
    structure.updateMatrix();

    const fan = new GeoBuilder().add(capsule(0.26, 0.42), '#ffffff', { at: [0, 0.45, 0] }).add(ball(0.24, 10), '#ffe0c2', { at: [0, 1.08, 0] }).build();
    const fans = new InstancedMesh(fan, new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), FAN_ROWS * FAN_COLUMNS);
    const palette = ['#ff5a7a', '#ffd23e', '#3fd2c7', '#5a8bff', '#b57bff', '#ffffff', '#ff934a'];
    for (let row = 0; row < FAN_ROWS; row++) {
      for (let c = 0; c < FAN_COLUMNS; c++) {
        const position = new Vector3((c - (FAN_COLUMNS - 1) / 2) * 1.05 + rng.range(-0.15, 0.15), row * 0.8 + 0.25, row * 1.5).applyMatrix4(structure.matrix);
        fans.setColorAt(this.fanBase.length, new Color(rng.pick(palette)));
        this.fanBase.push({ position, rotation, phase: rng.range(0, 9) });
      }
    }
    fans.castShadow = true;
    fans.frustumCulled = false;
    this.group.add(fans);
    return fans;
  }

  /** 斷橋兩端的發光邊緣，提醒玩家準備起跳。 */
  private addGapEdges(): void {
    const { main } = this.track;
    for (let i = 0; i < main.count; i++) {
      const here = this.track.isGapAt(i * main.step);
      const next = this.track.isGapAt(((i + 1) % main.count) * main.step);
      if (here === next) continue;
      const at = here ? i + 1 : i;
      const color = this.theme.id === 'neon' ? glowing(here ? this.theme.line : '#ff3b30', NEON.warning) : new Color(this.theme.wallAccent).multiplyScalar(2.2);
      const width = (main.hw[at] + main.shoulder) * 2;
      const edge = new Mesh(new BoxGeometry(width, 0.5, 0.35), new MeshBasicMaterial({ color }));
      edge.position.set(main.px[at], main.py[at] - 0.28, main.pz[at]);
      edge.rotation.y = Math.atan2(main.tx[at], main.tz[at]);
      this.group.add(edge);
    }
  }
}

/** 貼合路面的長方形貼片，heightAt 為額外高度（t 為 0 到 1 的前後比例）。 */
const patchGeometry = (
  ribbon: Ribbon, s: number, length: number, lateral: number, halfWidth: number, heightAt: (t: number) => number, segments = RAMP_SEGMENTS,
): BufferGeometry => {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const p = { x: 0, y: 0, z: 0 };
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    for (const side of [-1, 1]) {
      ribbon.pointAt(s + length * t, lateral + side * halfWidth, p);
      position.push(p.x, p.y + heightAt(t), p.z);
      uv.push(side < 0 ? 0 : 1, t);
    }
    if (i > 0) {
      const a = (i - 1) * 2;
      index.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
};

const createRamp = (ramp: Ramp, theme: ThemeDef): Group => {
  const profile = (t: number): number => ramp.height * t * (0.45 + 0.55 * t);
  const group = new Group();
  const texture = createChevronTexture(theme.id === 'neon' ? '#2a1c5c' : '#ff8a2b', theme.id === 'neon' ? '#5cf2ff' : '#fff3d6');
  texture.wrapS = RepeatWrapping;
  texture.center.set(0.5, 0.5);
  texture.rotation = -Math.PI / 2;
  texture.repeat.set(1.5, 2);
  const glow = theme.id === 'neon' ? 1.1 : 0.25;
  const top = new Mesh(
    patchGeometry(ramp.ribbon, ramp.s, ramp.length, ramp.lateral, ramp.halfWidth, (t) => profile(t) + 0.04),
    new MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: new Color(1, 1, 1), emissiveIntensity: glow, roughness: 0.5, side: DoubleSide }),
  );
  top.castShadow = true;
  top.receiveShadow = true;
  group.add(top, new Mesh(rampSides(ramp, profile), new MeshStandardMaterial({ color: theme.wall, roughness: 0.6, side: DoubleSide })));
  return group;
};

const rampSides = (ramp: Ramp, profile: (t: number) => number): BufferGeometry => {
  const position: number[] = [];
  const p = { x: 0, y: 0, z: 0 };
  const quad = (points: readonly (readonly [number, number, number])[]): void => {
    const [a, b, c, d] = points;
    position.push(...a, ...b, ...c, ...a, ...c, ...d);
  };
  const at = (t: number, side: number, raised: boolean): [number, number, number] => {
    ramp.ribbon.pointAt(ramp.s + ramp.length * t, ramp.lateral + side * ramp.halfWidth, p);
    return [p.x, p.y + (raised ? profile(t) + 0.03 : -0.1), p.z];
  };
  for (const side of [-1, 1]) {
    for (let i = 0; i < RAMP_SEGMENTS; i++) {
      const t0 = i / RAMP_SEGMENTS;
      const t1 = (i + 1) / RAMP_SEGMENTS;
      quad([at(t0, side, false), at(t1, side, false), at(t1, side, true), at(t0, side, true)]);
    }
  }
  quad([at(1, -1, false), at(1, 1, false), at(1, 1, true), at(1, -1, true)]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.computeVertexNormals();
  return geometry;
};

const createPadMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    uniforms: { uTime: { value: 0 }, uA: { value: new Color('#ff7a18') }, uB: { value: new Color('#ffe14d') } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uA, uB; varying vec2 vUv;
      void main() {
        float x = abs(vUv.x - 0.5) * 2.0;
        float wave = fract(vUv.y * 3.0 - uTime * 2.4 + x * 0.75);
        float arrow = smoothstep(0.42, 0.5, wave) * smoothstep(0.98, 0.9, wave);
        float edge = smoothstep(0.86, 0.93, x);
        float fade = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        vec3 color = mix(uA, uB, arrow) * (0.35 + arrow * 2.2 + edge * 2.0);
        gl_FragColor = vec4(color * fade, 1.0);
      }`,
  });
