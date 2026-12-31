import { AdditiveBlending, Color, ConeGeometry, DoubleSide, Group, Mesh, ShaderMaterial, SphereGeometry, type Scene, type Vector3 } from 'three';
import { clamp, damp, lerp, lerpAngle, wrapAngle } from '../../core/math';
import type { BoostKind } from '../../sim/events';
import type { Kart } from '../../sim/kart/Kart';
import { TUNING } from '../../sim/kart/tuning';
import type { Track } from '../../sim/track/Track';
import type { Particles } from '../fx/Particles';
import type { SkidMarks } from '../fx/SkidMarks';
import type { RoadRoll } from '../track/RoadRoll';
import { ContactShadow } from './ContactShadow';
import { ImpactSway, toLocal, type Direction } from './ImpactSway';
import { KartModel } from './KartModel';
import { puffOn, spacingFor, TyreSpray, type Palette } from './tyreSpray';

/** 甩尾集氣各階段的火花顏色：未集滿、一階、二階、三階。 */
export const DRIFT_COLORS = [new Color(1.4, 1.2, 0.8), new Color(0.25, 1.1, 3.2), new Color(3.4, 1.35, 0.15), new Color(3.1, 0.4, 3.3)] as const;
const DRIFT_VISUAL_YAW = 0.34;
const SPIN_TURNS = 2;

const flameMaterial = (): ShaderMaterial => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
  uniforms: { uTime: { value: 0 }, uPower: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uTime, uPower; varying vec2 vUv;
    void main() {
      float flicker = 0.8 + 0.2 * sin(vUv.x * 25.0 + uTime * 60.0);
      float body = smoothstep(1.0, 0.1, vUv.y) * flicker;
      vec3 color = mix(vec3(0.3, 0.8, 3.0), vec3(3.5, 1.2, 0.2), smoothstep(0.0, 0.45, vUv.y));
      gl_FragColor = vec4(color * body * uPower, 1.0);
    }`,
});

const shieldMaterial = (): ShaderMaterial => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uColor: { value: new Color(0.35, 0.95, 1.6) }, uFade: { value: 1 } },
  vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }',
  fragmentShader: `uniform float uTime, uFade; uniform vec3 uColor; varying vec3 vN; varying vec3 vV; varying vec3 vP;
    void main() {
      float rim = pow(max(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0), 2.2);
      float swirl = 0.5 + 0.5 * sin(vP.y * 5.0 + vP.x * 3.0 + uTime * 4.0);
      gl_FragColor = vec4(uColor * (rim * 1.6 + swirl * 0.1 + 0.04) * uFade, 1.0);
    }`,
});

/** 車身底部外緣與中心的距離，晃動時據此抬高車身，避免陷入地面。 */
const HALF_WIDTH = 0.75;
const HALF_LENGTH = 1.5;

const FADE_RATE = 12;

const flameGeometry = new ConeGeometry(0.17, 1, 12, 1, true).translate(0, 0.5, 0).rotateX(-Math.PI / 2);
const bubbleGeometry = new SphereGeometry(1.75, 32, 20);

/** 把一輛模擬車輛轉成畫面：內插位置、車身動態與所有伴隨特效。唯讀模擬狀態。 */
export class KartView {
  /** 平路座標下的位置與朝向；翻滾路段的位移由外層的 mount 負責。 */
  readonly root = new Group();
  private readonly mount = new Group();
  readonly model: KartModel;
  /** 內插後的世界座標與朝向，供鏡頭與音效使用。 */
  yaw = 0;
  private readonly flames: Mesh<ConeGeometry, ShaderMaterial>[];
  private readonly bubble: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly shadow = new ContactShadow();
  private readonly aura = new Color();
  private contact = 1;
  private driftYaw = 0;
  private lean = 0;
  private squash = 0;
  private flamePower = 0;
  private scale = 1;
  private wheelAngle = 0;
  private trickSpin = 0;
  private emitTimer = 0;
  private opacity = 1;
  /** 目前生效中的加速種類，決定畫面效果強弱。 */
  boostKind: BoostKind | null = null;
  private wasDrifting = false;
  private readonly sway: ImpactSway;
  private ground: { readonly track: Track; readonly palette: Palette; readonly spray: TyreSpray } | null = null;

  constructor(readonly kart: Kart, private readonly scene: Scene, private readonly particles: Particles, private readonly skids: SkidMarks, motion = 1, private readonly roll: RoadRoll | null = null) {
    this.sway = new ImpactSway(motion);
    this.model = new KartModel(kart.character);
    this.root.add(this.model.root, this.shadow.mesh);
    const material = flameMaterial();
    this.flames = this.model.exhausts.map(([x, y, z]) => {
      const flame = new Mesh(flameGeometry, material);
      flame.position.set(x, y + 0.03, z - 0.05);
      flame.rotation.x = 0.12;
      flame.renderOrder = 15;
      this.model.body.add(flame);
      return flame;
    });
    this.bubble = new Mesh(bubbleGeometry, shieldMaterial());
    this.bubble.position.y = 0.8;
    this.bubble.renderOrder = 16;
    this.root.add(this.bubble);
    this.mount.matrixAutoUpdate = false;
    this.mount.add(this.root);
    scene.add(this.mount);
  }

  /** 畫面上實際顯示的位置。 */
  shownAt(out: Vector3): Vector3 {
    return out.copy(this.root.position).applyMatrix4(this.mount.matrix);
  }

  /** 落地、受擊等瞬間壓縮。 */
  punch(amount: number): void {
    this.squash = Math.max(this.squash, amount);
  }

  /** 碰撞使車身晃動；push 為世界座標的受力方向，mass 為輕重造成的倍率。 */
  impact(push: Direction, intensity: number, mass: number): void {
    this.sway.hit(toLocal(push, this.root.rotation.y), intensity, mass);
  }

  /** 擋住玩家視線時逐漸淡出，target 為 1 時恢復。 */
  fadeTo(target: number, dt: number): void {
    this.opacity = damp(this.opacity, target, FADE_RATE, dt);
    this.model.opacity = this.opacity;
  }

  update(alpha: number, dt: number, time: number): void {
    const { kart } = this;
    if (kart.boostTime <= 0) this.boostKind = null;
    const { body, driver, head, scarf, wheels } = this.model;
    this.root.position.set(lerp(kart.prevX, kart.x, alpha), lerp(kart.prevY, kart.y, alpha), lerp(kart.prevZ, kart.z, alpha));
    if (this.roll) {
      const { x, y, z } = this.root.position;
      this.roll.frameAt(x, y, z, this.mount.matrix);
      this.mount.matrixWorldNeedsUpdate = true;
    }
    const previousYaw = this.yaw;
    this.yaw = lerpAngle(kart.prevYaw, kart.yaw, alpha);
    // 放開甩尾時模擬會讓車頭立即回正；把差值併入視覺偏角，由下方阻尼平滑消除
    if (this.wasDrifting && kart.driftDir === 0) this.driftYaw += wrapAngle(previousYaw - this.yaw);
    this.wasDrifting = kart.driftDir !== 0;

    this.driftYaw = damp(this.driftYaw, -kart.driftDir * DRIFT_VISUAL_YAW, 9, dt);
    const spin = kart.spinTime > 0 ? (1 - kart.spinTime / TUNING.spinTime) ** 0.6 * SPIN_TURNS * Math.PI * 2 : 0;
    this.trickSpin = kart.tricked && !kart.grounded ? Math.min(this.trickSpin + dt * 11, Math.PI * 2) : 0;
    this.root.rotation.set(0, this.yaw + this.driftYaw + spin, 0);

    const corner = clamp(kart.speed / TUNING.topSpeed, 0, 1.2) * kart.steer;
    this.lean = damp(this.lean, corner * 0.13 + kart.driftDir * 0.1, 8, dt);
    this.squash = damp(this.squash, 0, 7, dt);
    this.scale = damp(this.scale, kart.shrink > 0 ? 0.55 : 1, 8, dt);
    const squashY = 1 - this.squash * 0.35;
    this.model.root.scale.set(this.scale * (1 + this.squash * 0.18), this.scale * squashY, this.scale * (1 + this.squash * 0.18));
    this.model.root.rotation.set(-kart.pitch - this.trickSpin, 0, -kart.roll);
    this.model.root.position.y = kart.tricked ? Math.sin(Math.min(this.trickSpin, Math.PI)) * 0.8 : 0;
    const rumble = kart.grounded && kart.speed > 4 ? Math.sin(time * 47 + kart.id) * 0.008 : 0;
    const { sway } = this;
    if (kart.respawn > 0) sway.reset();
    sway.update(dt, kart.spinTime <= 0 && !kart.tricked);
    const roll = this.lean + sway.roll;
    const lift = HALF_WIDTH * Math.max(0, Math.abs(roll) - Math.abs(this.lean)) + HALF_LENGTH * Math.abs(Math.sin(sway.pitch));
    body.rotation.set((kart.boostTime > 0 ? -0.05 : 0) + sway.pitch, 0, roll);
    body.position.set(sway.shift, rumble + lift, 0);
    driver.rotation.z = -this.lean * 1.5 + sway.driverRoll;
    head.rotation.set(0.05 + sway.headPitch, -kart.steer * 0.42 + (kart.driftDir ? kart.driftDir * 0.18 : 0), -this.lean * 0.6 + sway.headRoll);

    const wind = clamp(kart.speed / TUNING.topSpeed, 0, 1.4);
    const flutter = Math.sin(time * (7 + wind * 9) + kart.id) * (0.05 + wind * 0.09);
    scarf.rotation.set(-0.95 + wind * 0.85 + flutter, -kart.steer * 0.25 + flutter * 0.8, 0);
    this.contact = damp(this.contact, kart.grounded ? 1 : 0, 14, dt);

    this.wheelAngle += (kart.speed * dt) / 0.36;
    for (const wheel of wheels) {
      wheel.mesh.rotation.x = this.wheelAngle * (0.36 / wheel.radius);
      wheel.pivot.rotation.y = wheel.front ? -kart.steer * 0.4 + kart.driftDir * 0.32 : 0;
    }
    const blinking = kart.invulnerable > 0 && kart.spinTime <= 0 && kart.prism <= 0;
    this.model.root.visible = kart.comet > 0 ? false : !blinking || Math.floor(time * 14) % 2 === 0;
    this.shadow.update(this.model.root.visible ? this.contact : 0, kart.pitch, kart.roll, this.scale);
    this.updateEffects(dt, time);
  }

  private updateEffects(dt: number, time: number): void {
    const { kart } = this;
    this.flamePower = damp(this.flamePower, kart.boostTime > 0 ? 1 : 0, 12, dt);
    for (const flame of this.flames) {
      flame.visible = this.flamePower > 0.03;
      flame.scale.set(1, 1, this.flamePower * (1.25 + Math.sin(time * 50) * 0.18));
      flame.material.uniforms.uPower.value = this.flamePower * this.opacity;
      flame.material.uniforms.uTime.value = time;
    }
    this.bubble.visible = kart.shield > 0;
    if (kart.shield > 0) {
      this.bubble.material.uniforms.uTime.value = time;
      this.bubble.material.uniforms.uFade.value = (kart.shield < 2 ? 0.55 + 0.45 * Math.sin(time * 14) : 1) * this.opacity;
      this.bubble.scale.setScalar(1 + Math.sin(time * 5) * 0.03);
    }
    if (kart.prism > 0) this.model.setAura(this.aura.setHSL((time * 1.4) % 1, 1, 0.5), kart.prism < 1.5 ? 0.25 + 0.35 * Math.abs(Math.sin(time * 10)) : 0.75);
    else this.model.setAura(this.aura.set(0, 0, 0), 0);
    this.drawSkids();
    this.drawSpray();

    // 粒子以固定頻率產生，數量不隨螢幕更新率改變
    this.emitTimer += dt;
    const interval = 1 / 60;
    let budget = 3;
    while (this.emitTimer >= interval && budget-- > 0) {
      this.emitTimer -= interval;
      // 淡出中的車同步減少尾焰與煙霧，否則特效仍會擋住視線
      if (Math.random() <= this.opacity) this.emitParticles();
    }
    if (budget < 0) this.emitTimer = 0;
  }

  private drawSkids(): void {
    const { kart } = this;
    const active = kart.grounded && (kart.driftDir !== 0 || kart.spinTime > 0.2) && Math.abs(kart.speed) > 4;
    const heading = this.root.rotation.y;
    [-0.8, 0.8].forEach((side, i) => {
      const [x, z] = this.toWorld(side, -0.74, heading);
      this.skids.draw(kart.id * 2 + i, active, x, kart.y, z, heading, 0.42);
    });
  }

  /** 後輪沿途揚起的煙塵，種類依路面而定。 */
  private drawSpray(): void {
    const { kart, ground } = this;
    if (!ground) return;
    const rolling = kart.grounded && kart.speed > 6 && kart.comet <= 0;
    const puff = rolling ? puffOn(ground.palette, ground.track.surfaceAt(kart.cursor), kart.driftDir !== 0) : null;
    const { x: px, y, z: pz } = this.root.position;
    [-0.85, 0.85].forEach((side, wheel) => {
      const [x, z] = puff ? this.toWorld(side, -0.9, this.root.rotation.y) : [px, pz];
      ground.spray.trace(wheel, x, y, z, puff, kart.speed, this.opacity);
    });
  }

  private emitParticles(): void {
    const { kart, particles } = this;
    const p = this.root.position;
    const heading = this.root.rotation.y;
    const jitter = (amount: number): number => (Math.random() - 0.5) * amount;
    const backX = -Math.sin(heading);
    const backZ = -Math.cos(heading);

    if (kart.driftDir !== 0 && kart.grounded) {
      const color = DRIFT_COLORS[kart.driftTier];
      for (const side of [-0.85, 0.85]) {
        const [x, z] = this.toWorld(side, -0.85, heading);
        const count = kart.driftTier > 0 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          particles.emitGlow({
            x: x + jitter(0.2), y: p.y + 0.12, z: z + jitter(0.2), vx: backX * (4 + Math.random() * 6) + jitter(5), vy: 1.5 + Math.random() * 3.5,
            vz: backZ * (4 + Math.random() * 6) + jitter(5), life: 0.2 + Math.random() * 0.25, size: kart.driftTier > 0 ? 0.1 + kart.driftTier * 0.03 : 0.055, color, gravity: 13, stretch: 0.35,
          });
        }
        if (kart.driftTier > 0) particles.emitGlow({ x, y: p.y + 0.18, z, life: 0.07, size: 0.75 + kart.driftTier * 0.16, color, alpha: 0.5 });
      }
    }
    if (kart.comet > 0) this.emitComet(jitter);
    if (kart.prism > 0) {
      particles.emitGlow({ x: p.x + jitter(2), y: p.y + 0.3 + Math.random() * 1.6, z: p.z + jitter(2), vy: 1, life: 0.5, size: 0.28, grow: 0.2, color: this.aura.clone().multiplyScalar(3) });
    }
    if (kart.stall > 0) particles.emitSmoke({ x: p.x + backX, y: p.y + 0.6, z: p.z + backZ, vx: jitter(2), vy: 2, vz: jitter(2), life: 0.8, size: 0.7, grow: 3, color: new Color(0.15, 0.15, 0.18), alpha: 0.5 });
  }

  /** 由場景設定腳下的賽道與揚塵種類；未設定時不揚塵。 */
  setGround(track: Track, palette: Palette, density: number): void {
    this.ground = { track, palette, spray: new TyreSpray(this.particles, spacingFor(density)) };
  }

  private emitComet(jitter: (n: number) => number): void {
    const p = this.root.position;
    const hot = new Color(0.6, 1.5, 3.4);
    const core = new Color(2.6, 2.8, 3.4);
    this.particles.emitGlow({ x: p.x, y: p.y + 1, z: p.z, life: 0.06, size: 3.6, color: core, alpha: 0.6 });
    for (let i = 0; i < 4; i++) {
      this.particles.emitGlow({ x: p.x + jitter(1.5), y: p.y + 1 + jitter(1.5), z: p.z + jitter(1.5), vx: jitter(3), vy: jitter(3), vz: jitter(3), life: 0.45, size: 1.1, grow: 0.1, color: hot, alpha: 0.6 });
    }
  }

  private toWorld(localX: number, localZ: number, yaw: number): readonly [number, number] {
    const p = this.root.position;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    return [p.x + localX * cos + localZ * sin, p.z - localX * sin + localZ * cos];
  }

  dispose(): void {
    this.scene.remove(this.mount);
  }
}
