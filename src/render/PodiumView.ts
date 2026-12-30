import {
  BackSide, CanvasTexture, Color, CylinderGeometry, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, SpotLight, SRGBColorSpace, type Group, type WebGLRenderTarget,
} from 'three';
import type { CharacterDef, CupId } from '../data/types';
import { Confetti } from './fx/Confetti';
import { box, disposeTree, GeoBuilder } from './geometry';
import { KartModel } from './kart/KartModel';
import type { Stage } from './Stage';
import { createStudioEnvironment } from './studio';
import { createTrophy } from './trophy';

const CONFETTI_COUNT = 170;
const BLOCK_WIDTH = 3.1;
/** 依名次排列：冠軍在中間最高，亞軍在畫面左側。 */
const BLOCKS = [
  { x: 0, height: 1.7, color: '#ffc22e' },
  { x: -BLOCK_WIDTH - 0.12, height: 1.1, color: '#b9c6dc' },
  { x: BLOCK_WIDTH + 0.12, height: 0.7, color: '#cf7f43' },
] as const;
/** 沒上頒獎台的玩家停在台前觀禮。 */
const SPECTATOR = { x: 0.4, z: 5.4, yaw: 0.45 };
const TROPHY_HEIGHT = 2.6;
const TROPHY_SCALE = 0.85;
/** 橫放時鏡頭右移量與畫面比例的倍數，讓頒獎台落在左半邊中央。 */
const WIDE_SHIFT = 2.65;

interface Racer {
  readonly model: KartModel;
  readonly y: number;
  readonly yaw: number;
  readonly cheer: number;
}

export interface PodiumCast {
  /** 依總名次排列的車手。 */
  readonly ranking: readonly CharacterDef[];
  /** 玩家在 ranking 中的位置。 */
  readonly player: number;
  readonly cup: CupId | null;
}

/** 大獎賽結束後的頒獎典禮。 */
export class PodiumView {
  private readonly scene = new Scene();
  private readonly environment: WebGLRenderTarget;
  private readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly confetti: Confetti | null;
  private readonly racers: readonly Racer[];
  private readonly trophy: Group | null;
  private readonly trophyY: number;
  private readonly key = new SpotLight('#fff1dc', 420, 40, 0.62, 0.7);
  /** 玩家要求減少動態效果時為 0，整個場景靜止。 */
  private readonly motion = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
  private time = 0;

  constructor(private readonly stage: Stage, { ranking, player, cup }: PodiumCast) {
    this.environment = createStudioEnvironment(stage.renderer);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.5;
    this.sky = createSky();
    this.scene.add(this.sky, createFloor(), ...BLOCKS.flatMap((block, i) => createBlock(block, i + 1)));
    this.addLights();
    this.racers = this.placeRacers(ranking, player);
    // 有獎盃代表玩家在台上，獎盃浮在自己的車上方
    const block = cup ? BLOCKS[player] : null;
    this.trophy = cup ? createTrophy(cup) : null;
    this.trophyY = (block?.height ?? 0) + TROPHY_HEIGHT;
    if (this.trophy && block) {
      this.trophy.position.set(block.x, this.trophyY, 0.2);
      this.trophy.scale.setScalar(TROPHY_SCALE);
      this.scene.add(this.trophy);
    }
    this.confetti = this.motion ? new Confetti(CONFETTI_COUNT) : null;
    if (this.confetti) this.scene.add(this.confetti.mesh);
    stage.setScene(this.scene, 1, 0.35);
  }

  update(dt: number): void {
    this.time += dt * this.motion;
    const { time, motion } = this;
    this.sky.material.uniforms.uTime.value = time;
    this.confetti?.update(time);
    for (const { model, y, yaw, cheer } of this.racers) {
      model.root.position.y = y + Math.abs(Math.sin(time * 3.4 + yaw)) * cheer * motion;
      model.head.rotation.y = Math.sin(time * 1.6 + yaw * 3) * 0.35;
      model.driver.rotation.z = Math.sin(time * 3.4 + yaw) * cheer * motion * 0.35;
    }
    if (this.trophy) {
      this.trophy.position.y = this.trophyY + Math.sin(time * 1.8) * 0.08;
      this.trophy.rotation.y = Math.sin(time * 0.9) * 0.7;
    }
    this.aimCamera();
  }

  /** 橫放時頒獎台偏左、直放時偏上，把空間留給成績面板。 */
  private aimCamera(): void {
    const { camera } = this.stage;
    const portrait = camera.aspect < 1;
    const sway = Math.sin(this.time * 0.35) * 1.1;
    camera.fov = portrait ? 50 : 36;
    const [shift, lower, distance] = portrait ? [0, -3.6, 26] : [WIDE_SHIFT * camera.aspect, 1.5, 18];
    camera.position.set(shift + sway, portrait ? 3.4 : 3.6, distance);
    camera.lookAt(shift, lower, 0);
    camera.updateProjectionMatrix();
  }

  private addLights(): void {
    const { key } = this;
    key.position.set(4, 11, 10);
    key.target.position.set(0, 1, 0);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(1024);
    key.shadow.bias = -0.0005;
    const rim = new DirectionalLight('#8fa8ff', 2);
    rim.position.set(-6, 6, -8);
    this.scene.add(key, key.target, rim, new HemisphereLight('#e8dcff', '#2c2044', 1));
  }

  private placeRacers(ranking: readonly CharacterDef[], player: number): Racer[] {
    const place = (character: CharacterDef, x: number, y: number, z: number, yaw: number, cheer: number): Racer => {
      const model = new KartModel(character);
      model.root.position.set(x, y, z);
      model.root.rotation.y = yaw;
      this.scene.add(model.root);
      return { model, y, yaw, cheer };
    };
    const winners = BLOCKS.map(({ x, height }, i) => place(ranking[i], x, height, 0, x * -0.06 + 0.25, 0.26 - i * 0.08));
    if (player < BLOCKS.length) return winners;
    return [...winners, place(ranking[player], SPECTATOR.x, 0, SPECTATOR.z, SPECTATOR.yaw, 0.05)];
  }

  dispose(): void {
    this.key.shadow.dispose();
    disposeTree(this.scene);
    this.environment.dispose();
  }
}

const createSky = (): Mesh<SphereGeometry, ShaderMaterial> => new Mesh(new SphereGeometry(60, 32, 20), new ShaderMaterial({
  side: BackSide, depthWrite: false, uniforms: { uTime: { value: 0 } },
  vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uTime; varying vec3 vP;
    void main() {
      vec3 d = normalize(vP);
      float angle = atan(d.x, d.y + 0.12);
      float ray = smoothstep(0.35, 0.65, abs(fract(angle * 2.5465 + uTime * 0.025) - 0.5) * 2.0);
      float glow = exp(-length(d.xy - vec2(0.0, 0.06)) * 2.6);
      vec3 base = mix(vec3(0.09, 0.05, 0.22), vec3(0.42, 0.14, 0.42), glow);
      gl_FragColor = vec4(base + vec3(0.55, 0.3, 0.12) * ray * glow * 0.55, 1.0);
    }`,
}));

const createFloor = (): Mesh => {
  const floor = new Mesh(new CylinderGeometry(11, 11.4, 0.3, 72), new MeshStandardMaterial({ color: '#33264f', roughness: 0.5, metalness: 0.3 }));
  floor.position.y = -0.15;
  floor.receiveShadow = true;
  return floor;
};

const numberTexture = (rank: number): CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('無法建立頒獎台數字貼圖');
  context.font = 'italic 900 104px "Avenir Next", sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#ffffff';
  context.fillText(String(rank), 60, 70);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
};

const createBlock = ({ x, height, color }: (typeof BLOCKS)[number], rank: number): Mesh[] => {
  const depth = 3.6;
  const geometry = new GeoBuilder()
    .add(box(BLOCK_WIDTH, height, depth, 0.08), new Color(color).multiplyScalar(0.62), { at: [0, height / 2, 0] })
    .add(box(BLOCK_WIDTH + 0.08, 0.16, depth + 0.08, 0.05), color, { at: [0, height - 0.06, 0] })
    .build();
  const block = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.3 }));
  block.position.x = x;
  block.castShadow = true;
  block.receiveShadow = true;
  const size = Math.min(1.1, height * 0.85);
  const label = new Mesh(new PlaneGeometry(size, size), new MeshBasicMaterial({ map: numberTexture(rank), transparent: true }));
  label.position.set(x, (height - 0.14) / 2, depth / 2 + 0.06);
  return [block, label];
};
