import { Color, Group, InstancedMesh, Matrix4, MeshPhysicalMaterial, Quaternion, Vector3, type Mesh, type Scene, type ShaderMaterial } from 'three';
import { lerp } from '../../core/math';
import type { ThemeDef } from '../../data/types';
import type { Entity, EntityKind } from '../../sim/items/entities';
import type { Pickup } from '../../sim/race/pickups';
import type { RaceWorld } from '../../sim/race/RaceWorld';
import type { Particles } from '../fx/Particles';
import type { RoadRoll } from '../track/RoadRoll';
import { coinGeometry, createHazardModel, createItemBoxMaterial, createItemModel, itemBoxCoreGeometry, itemBoxGeometry } from './models';

const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const UP = new Vector3(0, 1, 0);
const TILT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 1).normalize(), 0.5);
const TRAIL: Partial<Record<EntityKind, Color>> = { disc: new Color(0.3, 2.4, 1.2), seeker: new Color(3, 1.2, 0.2) };
const HAZARD_RADIUS = 1.5;

/** 賽道上所有道具相關物件：道具箱、金幣、投射物與障礙物。 */
export class ItemViews {
  private readonly boxes: InstancedMesh;
  private readonly cores: InstancedMesh;
  private readonly coins: InstancedMesh;
  private readonly boxPickups: readonly Pickup[];
  private readonly coinPickups: readonly Pickup[];
  private readonly entityMeshes = new Map<number, { mesh: Mesh; kind: EntityKind }>();
  private readonly pool = new Map<EntityKind, Mesh[]>();
  private readonly hazards: Group[];
  private readonly matrix = new Matrix4();
  private readonly frame = new Matrix4();
  private readonly quaternion = new Quaternion();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  /** 重新出現時的彈出動畫進度。 */
  private readonly pop = new Map<Pickup, number>();

  constructor(private readonly world: RaceWorld, private readonly scene: Scene, theme: ThemeDef, private readonly particles: Particles, private readonly roll: RoadRoll | null = null) {
    this.boxPickups = world.pickups.filter((p) => p.kind === 'box');
    this.coinPickups = world.pickups.filter((p) => p.kind === 'coin');
    const gold = new MeshPhysicalMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.22, emissive: new Color('#ff9d00'), emissiveIntensity: 0.45 });
    const white = new MeshPhysicalMaterial({ color: '#ffffff', emissive: new Color('#fff3b0'), emissiveIntensity: 0.9 });
    this.boxes = new InstancedMesh(itemBoxGeometry(), createItemBoxMaterial(), Math.max(1, this.boxPickups.length));
    this.cores = new InstancedMesh(itemBoxCoreGeometry(), white, Math.max(1, this.boxPickups.length));
    this.coins = new InstancedMesh(coinGeometry(), gold, Math.max(1, this.coinPickups.length));
    this.boxes.renderOrder = 12;
    for (const mesh of [this.boxes, this.cores, this.coins]) {
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    this.coins.castShadow = true;
    this.boxes.count = this.cores.count = this.boxPickups.length;
    this.hazards = world.hazards.map(() => createHazardModel(theme.id));
    this.hazards.forEach((h) => scene.add(h));
  }

  update(alpha: number, dt: number, time: number): void {
    (this.boxes.material as ShaderMaterial).uniforms.uTime.value = time;
    this.boxPickups.forEach((pickup, i) => {
      const size = this.popScale(pickup, dt);
      const bob = Math.sin(time * 2.2 + i) * 0.13;
      this.quaternion.setFromAxisAngle(UP, time * 1.1 + i * 0.6).multiply(TILT);
      this.place(this.boxes, i, pickup, bob, size);
      this.quaternion.setFromAxisAngle(UP, -time * 2.2);
      this.place(this.cores, i, pickup, bob, size);
    });
    this.coinPickups.forEach((pickup, i) => {
      this.quaternion.setFromAxisAngle(UP, time * 3 + i * 0.35);
      this.place(this.coins, i, pickup, Math.sin(time * 3 + i * 0.35) * 0.08, this.popScale(pickup, dt));
    });
    for (const mesh of [this.boxes, this.cores, this.coins]) mesh.instanceMatrix.needsUpdate = true;
    this.updateEntities(alpha, time);
    this.updateHazards(alpha, dt);
  }

  private popScale(pickup: Pickup, dt: number): number {
    if (pickup.cooldown > 0) {
      this.pop.set(pickup, 0);
      return 0;
    }
    const progress = Math.min(1, (this.pop.get(pickup) ?? 1) + dt * 3.5);
    this.pop.set(pickup, progress);
    return progress >= 1 ? 1 : 1 + Math.sin(progress * Math.PI) * 0.3 - (1 - progress);
  }

  private place(mesh: InstancedMesh, i: number, pickup: Pickup, bob: number, size: number): void {
    if (size <= 0) {
      mesh.setMatrixAt(i, HIDDEN);
      return;
    }
    this.position.set(pickup.x, pickup.y + bob, pickup.z);
    this.matrix.compose(this.position, this.quaternion, this.scale.setScalar(size));
    if (this.roll?.frameAt(this.position.x, this.position.y, this.position.z, this.frame)) this.matrix.premultiply(this.frame);
    mesh.setMatrixAt(i, this.matrix);
  }

  private updateEntities(alpha: number, time: number): void {
    const alive = new Set<number>();
    for (const entity of this.world.entities) {
      alive.add(entity.id);
      this.drawEntity(entity, alpha, time);
    }
    for (const [id, { mesh, kind }] of this.entityMeshes) {
      if (alive.has(id)) continue;
      mesh.visible = false;
      this.pool.set(kind, [...(this.pool.get(kind) ?? []), mesh]);
      this.entityMeshes.delete(id);
    }
  }

  private drawEntity(entity: Entity, alpha: number, time: number): void {
    const mesh = this.entityMeshes.get(entity.id)?.mesh ?? this.acquire(entity);
    const x = lerp(entity.prevX, entity.x, alpha);
    const y = lerp(entity.prevY, entity.y, alpha);
    const z = lerp(entity.prevZ, entity.z, alpha);
    mesh.position.set(x, y, z);
    mesh.rotation.set(0, 0, 0);
    const grow = Math.min(1, entity.age * 8 + 0.2);
    if (entity.kind === 'slime') {
      mesh.scale.set(1.5 * grow * (1 + Math.sin(time * 4) * 0.05), 1.3 * grow * (1 - Math.sin(time * 4) * 0.08), 1.5 * grow);
      mesh.position.y += 0.15;
    } else if (entity.kind === 'bomb') {
      const fuse = entity.life - entity.age < 1.4 ? Math.max(0, Math.sin(time * 28)) * 0.22 : 0;
      mesh.scale.setScalar(1.7 * grow * (1 + fuse));
      mesh.rotation.x = entity.grounded ? 0 : time * 6;
      this.particles.emitGlow({ x: x + 0.2, y: y + 1.2, z, vy: 2, life: 0.2, size: 0.4, color: new Color(3, 1.6, 0.3) });
    } else {
      mesh.scale.setScalar((entity.kind === 'disc' ? 1.35 : 1.6) * grow);
      mesh.rotation.y = entity.kind === 'disc' ? time * 18 : Math.atan2(entity.vx, entity.vz);
      const color = TRAIL[entity.kind];
      if (color) this.particles.emitGlow({ x, y, z, life: 0.3, size: 0.75, grow: 0.1, color, alpha: 0.6 });
    }
    this.roll?.carry(mesh);
  }

  private acquire(entity: Entity): Mesh {
    const pooled = this.pool.get(entity.kind)?.pop();
    const mesh = pooled ?? createItemModel(entity.kind);
    if (!pooled) this.scene.add(mesh);
    mesh.visible = true;
    this.entityMeshes.set(entity.id, { mesh, kind: entity.kind });
    return mesh;
  }

  private updateHazards(alpha: number, dt: number): void {
    this.world.hazards.forEach((hazard, i) => {
      const view = this.hazards[i];
      const x = lerp(hazard.prevX, hazard.x, alpha);
      const z = lerp(hazard.prevZ, hazard.z, alpha);
      const moved = Math.hypot(x - view.position.x, z - view.position.z);
      const direction = Math.sign((x - view.position.x) * Math.sin(view.rotation.y) + (z - view.position.z) * Math.cos(view.rotation.y)) || 1;
      view.position.set(x, lerp(hazard.prevY, hazard.y, alpha) + HAZARD_RADIUS, z);
      if (dt <= 0 || moved > 5) return;
      const { main } = this.world.track;
      // 沿橫向滾動：轉軸為賽道前進方向
      view.rotation.y = main.yawAt(hazard.s) - Math.PI / 2;
      view.children[0].rotation.x += (moved / HAZARD_RADIUS) * direction;
    });
  }
}
