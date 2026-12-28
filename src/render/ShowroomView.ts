import { Color, CylinderGeometry, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PMREMGenerator, Scene, SphereGeometry, BackSide, ShaderMaterial, SpotLight, TorusGeometry, type WebGLRenderTarget } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { damp } from '../core/math';
import type { CharacterDef } from '../data/types';
import { disposeTree } from './geometry';
import { KartModel } from './kart/KartModel';
import type { Stage } from './Stage';

const ENTRANCE = 0.45;
/** 直式畫面需退後，整輛車才能完整入鏡。 */
const PORTRAIT_DISTANCE = 13.5;

/** 選角畫面的 3D 展示台。 */
export class ShowroomView {
  private readonly scene = new Scene();
  private readonly environment: WebGLRenderTarget;
  private readonly backdrop: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly ring: Mesh<TorusGeometry, MeshBasicMaterial>;
  private readonly tint = new Color('#ff8a3c');
  private readonly models = new Map<string, KartModel>();
  private model: KartModel | null = null;
  private readonly key = new SpotLight('#fff1dc', 95, 30, 0.55, 0.6);
  private time = 0;
  private entrance = 0;

  constructor(private readonly stage: Stage) {
    const generator = new PMREMGenerator(stage.renderer);
    const room = new RoomEnvironment();
    this.environment = generator.fromScene(room, 0.03);
    room.dispose();
    generator.dispose();
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.55;
    this.backdrop = new Mesh(new SphereGeometry(40, 32, 20), new ShaderMaterial({
      side: BackSide, depthWrite: false, uniforms: { uTint: { value: this.tint }, uTime: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uTint; uniform float uTime; varying vec3 vP;
        void main() {
          vec3 d = normalize(vP);
          float stripe = smoothstep(0.48, 0.5, abs(fract((d.x + d.y * 0.6) * 5.0 + uTime * 0.04) - 0.5));
          vec3 base = mix(uTint * 0.5, uTint * 0.12, smoothstep(-0.1, 0.65, abs(d.y - 0.05)));
          gl_FragColor = vec4(base * (1.0 + stripe * 0.16), 1.0);
        }`,
    }));
    this.ring = new Mesh(new TorusGeometry(2.35, 0.045, 10, 72), new MeshBasicMaterial());
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.02;
    const platform = new Mesh(new CylinderGeometry(2.3, 2.5, 0.35, 64), new MeshStandardMaterial({ color: '#262a40', roughness: 0.18, metalness: 0.7 }));
    platform.position.y = -0.18;
    platform.receiveShadow = true;
    const { key } = this;
    key.position.set(4, 7.5, 5);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(1024);
    key.shadow.bias = -0.0005;
    const rim = new DirectionalLight('#8fc7ff', 2.2);
    rim.position.set(-5, 4, -6);
    this.scene.add(this.backdrop, this.ring, platform, key, rim, new HemisphereLight('#dfe8ff', '#30283c', 0.9));
    stage.setScene(this.scene, 1, 0.3);
  }

  show(character: CharacterDef): void {
    if (this.model?.character === character) return;
    if (this.model) this.scene.remove(this.model.root);
    this.model = this.models.get(character.id) ?? new KartModel(character);
    this.models.set(character.id, this.model);
    this.scene.add(this.model.root);
    this.entrance = 0;
  }

  update(dt: number): void {
    this.time += dt;
    this.entrance = Math.min(1, this.entrance + dt / ENTRANCE);
    const { camera } = this.stage;
    const portrait = camera.aspect < 1;
    camera.fov = portrait ? 46 : 34;
    // 模型偏左，右側留給角色資訊
    camera.position.set(portrait ? 0 : 1.35, portrait ? 2.6 : 1.95, portrait ? PORTRAIT_DISTANCE : 7.6);
    camera.lookAt(portrait ? 0 : 1.35, 0.5, 0);
    camera.updateProjectionMatrix();
    this.backdrop.material.uniforms.uTime.value = this.time;
    if (!this.model) return;
    const { root, head, wheels, character } = this.model;
    const paint = new Color(character.paint);
    this.tint.r = damp(this.tint.r, paint.r, 6, dt);
    this.tint.g = damp(this.tint.g, paint.g, 6, dt);
    this.tint.b = damp(this.tint.b, paint.b, 6, dt);
    this.ring.material.color.copy(this.tint).multiplyScalar(2.4);
    const eased = 1 - (1 - this.entrance) ** 3;
    root.rotation.y = 0.7 + this.time * 0.45;
    root.position.y = (1 - eased) * 1.3 + Math.abs(Math.sin(eased * Math.PI)) * 0.12;
    root.scale.setScalar(0.82 + eased * 0.4);
    head.rotation.y = Math.sin(this.time * 1.3) * 0.3;
    for (const wheel of wheels) wheel.pivot.rotation.y = wheel.front ? Math.sin(this.time * 1.3) * 0.3 : 0;
  }

  dispose(): void {
    this.key.shadow.dispose();
    disposeTree(this.scene);
    this.models.forEach((model) => disposeTree(model.root));
    this.environment.dispose();
  }
}
