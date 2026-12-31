import { AdditiveBlending, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, RingGeometry, ShaderMaterial, type BufferGeometry } from 'three';
import { hammerDrop, hammerWarning, HAMMER_HALF_LENGTH, HAMMER_RAISED, type Hammer } from '../../sim/race/hammers';
import type { RaceWorld } from '../../sim/race/RaceWorld';
import type { Track } from '../../sim/track/Track';
import type { Flow } from '../../sim/track/zones';
import { box, cylinder, GeoBuilder } from '../geometry';
import { createStonePillar } from './StonePillar';
import { GearGateProps } from './GearGateProps';
import { patchGeometry } from './patch';

/** 每段貼片的長度，夠短才會服貼彎道與坡度。 */
const PATCH_STEP = 2;
const ARROW_SPACING = 7;
/** 流動路面兩端淡入的長度。 */
const FLOW_FADE = 12;
const HAMMER_HEIGHT = 4;
const FORWARD = '#35d6ff';
const BACKWARD = '#ff8a3c';
const LIGHT = '#8f7bff';
const GLOW = '#4df0d8';

interface HammerView {
  readonly hammer: Hammer;
  readonly head: Group;
  readonly shadow: Mesh<BufferGeometry, MeshBasicMaterial>;
  /** 預告時發亮的部分；工廠重錘沒有。 */
  readonly glow: MeshBasicMaterial | null;
}

const createFlowMaterial = (color: string, length: number, speed: number): ShaderMaterial => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
  uniforms: { uTime: { value: 0 }, uColor: { value: new Color(color) }, uCount: { value: length / ARROW_SPACING }, uRate: { value: speed / ARROW_SPACING }, uFlip: { value: Math.sign(speed) || 1 }, uFade: { value: FLOW_FADE / length } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform float uTime, uCount, uRate, uFlip, uFade; uniform vec3 uColor; varying vec2 vUv;
    void main() {
      float x = abs(vUv.x - 0.5) * 2.0;
      // 箭頭朝流動方向：逆向時前後翻轉
      float wave = fract((vUv.y * uCount - uTime * uRate) * uFlip + x * 0.45);
      float arrow = smoothstep(0.7, 0.76, wave) * smoothstep(1.0, 0.94, wave);
      float edge = smoothstep(0.95, 0.98, x);
      // 起訖兩端漸淡，才不會在路面上突然切斷
      float ends = smoothstep(0.0, uFade, min(vUv.y, 1.0 - vUv.y));
      gl_FragColor = vec4(uColor * (0.12 + arrow * 0.75 + edge * 0.8) * ends, 1.0);
    }`,
});

/** 水流、輸送帶、重錘與低重力路段。目前為草稿外觀，只求看得懂規則。 */
export class MechanicProps {
  readonly group = new Group();
  private readonly flowMaterials: ShaderMaterial[] = [];
  private readonly hammers: readonly HammerView[];
  private readonly gates: readonly GearGateProps[];

  constructor(world: RaceWorld) {
    const { track } = world;
    track.flows.forEach((flow) => this.addFlow(flow));
    this.addLightGravity(track);
    this.hammers = world.hammers.map((hammer) => this.addHammer(hammer, track));
    this.gates = world.gearGates.map((gate) => new GearGateProps(gate));
    this.gates.forEach((gate) => this.group.add(gate.group));
  }

  /** raceTime 決定重錘位置，須與模擬相同；time 只用於動畫。 */
  update(raceTime: number, time: number): void {
    for (const material of this.flowMaterials) material.uniforms.uTime.value = time;
    for (const gate of this.gates) gate.update(raceTime);
    for (const { hammer, head, shadow, glow } of this.hammers) {
      const warning = hammerWarning(hammer, raceTime);
      const drop = hammerDrop(hammer, raceTime);
      const shake = drop === 0 && warning > 0 ? Math.sin(raceTime * 60) * 0.12 * warning : 0;
      head.position.y = hammer.y + (1 - drop) * HAMMER_RAISED + shake;
      glow?.color.set(GLOW).multiplyScalar(0.25 + 2 * Math.max(drop, warning));
      shadow.material.opacity = 0.15 + 0.6 * Math.max(drop, warning * (0.6 + 0.4 * Math.sin(raceTime * 22)));
    }
  }

  private addFlow({ ribbon, from, to, left, right, speed }: Flow): void {
    const half = ribbon.hw[ribbon.indexAt(from)];
    const length = to - from;
    const material = createFlowMaterial(speed > 0 ? FORWARD : BACKWARD, length, speed);
    this.flowMaterials.push(material);
    const lateral = ((left + right) / 2) * half;
    this.group.add(new Mesh(patchGeometry(ribbon, from, length, lateral, ((right - left) / 2) * half - 0.15, () => 0.05, Math.ceil(length / PATCH_STEP)), material));
  }

  /** 以一圈圈光環標出低重力路段的範圍。 */
  private addLightGravity({ main, lightGravity }: Track): void {
    const material = new MeshBasicMaterial({ color: LIGHT, transparent: true, opacity: 0.35, side: DoubleSide, depthWrite: false });
    for (const { from, to } of lightGravity) {
      for (let s = from; s <= to; s += 30) {
        const i = main.indexAt(s);
        const radius = main.hw[i] + main.shoulder + 3;
        const ring = new Mesh(new RingGeometry(radius, radius + 0.35, 48), material);
        ring.position.set(main.px[i], main.py[i], main.pz[i]);
        ring.rotation.y = main.yawAt(s);
        this.group.add(ring);
      }
    }
  }

  private addHammer(hammer: Hammer, track: Track): HammerView {
    const isPillar = track.def.theme.id === 'abyss';
    const { main } = track;
    const width = hammer.halfWidth * 2;
    const yaw = main.yawAt(hammer.s);
    const pillar = isPillar ? createStonePillar(hammer.halfWidth, HAMMER_HALF_LENGTH) : null;
    const model = new GeoBuilder()
      .add(box(width, HAMMER_HEIGHT, HAMMER_HALF_LENGTH * 2, 0.3), '#8b8f9c', { at: [0, HAMMER_HEIGHT / 2, 0] })
      .add(box(width + 0.3, 0.7, HAMMER_HALF_LENGTH * 2 + 0.3, 0.1), '#ffb03a', { at: [0, 0.6, 0] })
      .add(cylinder(0.7, 0.7, 16), '#5b5f6d', { at: [0, HAMMER_HEIGHT + 8, 0] }).build();
    const head = new Group();
    const mesh = new Mesh(model, new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4 }));
    mesh.castShadow = true;
    head.add(pillar?.model ?? mesh);
    head.position.set(hammer.x, hammer.y + HAMMER_RAISED, hammer.z);
    head.rotation.y = yaw;
    const shadow = new Mesh(
      patchGeometry(main, hammer.s - HAMMER_HALF_LENGTH, HAMMER_HALF_LENGTH * 2, hammer.lateral, hammer.halfWidth, () => 0.07),
      new MeshBasicMaterial({ color: '#ff9a1f', transparent: true, opacity: 0.15, depthWrite: false, side: DoubleSide }),
    );
    this.group.add(head, shadow);
    return { hammer, head, shadow, glow: pillar?.glow ?? null };
  }
}
