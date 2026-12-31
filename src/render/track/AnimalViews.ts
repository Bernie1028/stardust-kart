import { Color, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { clamp, dampAngle, damp, lerp, smoothstep } from '../../core/math';
import { CROSSING_HALF_WIDTH, STARTLE_TIME, type Animal, type Animals } from '../../sim/race/animals';
import type { Track } from '../../sim/track/Track';
import type { Terrain } from '../environment/Terrain';
import type { Particles } from '../fx/Particles';
import { box, GeoBuilder } from '../geometry';
import { createCow, createGroundhog, createMound, GROUNDHOG_SCALE, type CowModel } from '../scenery/farmAnimals';
import { withGrain } from '../surface';

/** 四隻腳的步伐順序，相差四分之一步；一步約 1.3 公尺。 */
const GAIT = [0, 0.5, 0.75, 0.25] as const;
const STRIDE = 1.3;
const LEG_SWING = 0.48;
/** 走路時身體左右搖擺的幅度。 */
const WADDLE = 0.045;
/** 被道具打到時嚇得跳起的高度。 */
const COW_JUMP = 0.8;
const GATE_OPEN = 1.45;
/** 牛離圍欄這麼近時，門已完全打開。 */
const GATE_NEAR = 3;
const GATE_FAR = 5.5;
const POST_HEIGHT = 1.45;
/** 探頭前每秒噴出的土塊數，以及探頭瞬間一次噴出的數量。噴得比車手高，正前方被車身擋住時仍看得到。 */
const DIG_RATE = 44;
const POP_BURST = 22;
const DIRT_RANGE = 130;
const DIRT_COLORS = ['#4a2f1c', '#6b4528', '#8a5f38'].map((color) => new Color(color));
const DUST_COLOR = new Color('#c9a67c');
/** 探頭時往上跳的高度與時間。 */
const HOP_HEIGHT = 0.7;
const HOP_TIME = 0.45;

interface CowView {
  readonly animal: Animal;
  readonly model: CowModel;
  readonly gates: readonly { readonly side: 1 | -1; readonly leaf: Group; readonly edge: number }[];
  yaw: number;
}

interface GroundhogView {
  readonly animal: Animal;
  readonly hog: Mesh;
  readonly mound: Mesh;
  /** 尚未噴出的土塊數（含小數）。 */
  pending: number;
  /** 這一次探出洞口後經過的時間；土堆消失才歸零，被撞回洞裡時不會再噴土。 */
  risen: number;
}

/** 牧場通道的門：門柱加上可以往外打開的門板。 */
const createGate = (track: Track, s: number, side: 1 | -1, color: string): { group: Group; leaf: Group; edge: number } => {
  const { main } = track;
  const material = withGrain(new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), 'wood');
  const addTo = (parent: Group, builder: GeoBuilder): void => {
    const mesh = new Mesh(builder.build(), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  };
  const edge = main.hw[main.indexAt(s)] + main.shoulder;
  const [hinge, latch] = [new Vector3(), new Vector3()];
  main.pointAt(s - CROSSING_HALF_WIDTH, side * (edge + 0.15), hinge);
  main.pointAt(s + CROSSING_HALF_WIDTH, side * (edge + 0.15), latch);
  const length = Math.hypot(latch.x - hinge.x, latch.z - hinge.z) - 0.3;
  const group = new Group();
  for (const p of [hinge, latch]) {
    const post = new Group();
    post.position.copy(p);
    addTo(post, new GeoBuilder().add(box(0.26, POST_HEIGHT, 0.26, 0.04), color, { at: [0, POST_HEIGHT / 2 - 0.25, 0] }).add(box(0.34, 0.08, 0.34, 0.03), color, { at: [0, POST_HEIGHT - 0.22, 0] }));
    group.add(post);
  }
  const leaf = new Group();
  leaf.position.copy(hinge);
  leaf.rotation.order = 'YXZ';
  leaf.rotation.y = Math.atan2(latch.x - hinge.x, latch.z - hinge.z);
  const bars = new GeoBuilder();
  for (const y of [0.28, 0.58, 0.88]) bars.add(box(0.07, 0.12, length, 0.02), color, { at: [0, y, length / 2 + 0.15] });
  for (const z of [0.2, length / 2, length]) bars.add(box(0.09, 0.8, 0.12, 0.02), color, { at: [0, 0.58, z + 0.1] });
  const panel = new Group();
  panel.rotation.x = -Math.atan2(latch.y - hinge.y, length);
  addTo(panel, bars);
  leaf.add(panel);
  group.add(leaf);
  return { group, leaf, edge };
};

/** 路過的乳牛、牧場門與土撥鼠。 */
export class AnimalViews {
  readonly group = new Group();
  private readonly cows: readonly CowView[];
  private readonly groundhogs: readonly GroundhogView[];
  private readonly closedYaw = new Map<Group, number>();

  constructor(animals: Animals, private readonly track: Track, private readonly terrain: Terrain | null, private readonly particles: Particles) {
    this.cows = animals.list.filter(({ kind }) => kind === 'cow').map((animal) => this.addCow(animal));
    this.groundhogs = animals.list.filter(({ kind }) => kind === 'groundhog').map((animal) => {
      const [hog, mound] = [createGroundhog(), createMound()];
      this.group.add(hog, mound);
      return { animal, hog, mound, pending: 0, risen: 0 };
    });
  }

  /** dt 為 0 時靜止（暫停）。viewer 為鏡頭位置，太遠的不噴土。 */
  update(alpha: number, dt: number, time: number, viewer: Vector3): void {
    for (const view of this.cows) this.updateCow(view, alpha, dt, time);
    for (const view of this.groundhogs) this.updateGroundhog(view, dt, time, viewer);
  }

  private addCow(animal: Animal): CowView {
    const model = createCow();
    this.group.add(model.root);
    const { wall } = this.track.def.theme;
    const gates = ([1, -1] as const).map((side) => {
      const { group, leaf, edge } = createGate(this.track, animal.s, side, wall);
      this.group.add(group);
      this.closedYaw.set(leaf, leaf.rotation.y);
      return { side, leaf, edge };
    });
    return { animal, model, gates, yaw: this.headingOf(animal, -Math.sign(animal.lateral) || 1) };
  }

  /** 沿橫向走時面對的方向；右方為 (-cos yaw, sin yaw)。 */
  private headingOf({ s }: Animal, direction: number): number {
    const yaw = this.track.main.yawAt(s);
    return Math.atan2(-Math.cos(yaw) * direction, Math.sin(yaw) * direction);
  }

  private updateCow(view: CowView, alpha: number, dt: number, time: number): void {
    const { animal, model: { root, head, legs, tail }, gates } = view;
    const x = lerp(animal.prevX, animal.x, alpha);
    const z = lerp(animal.prevZ, animal.z, alpha);
    const away = Math.abs(animal.lateral) - gates[0].edge;
    const road = lerp(animal.prevY, animal.y, alpha);
    const jump = Math.sin((animal.startled / STARTLE_TIME) * Math.PI) * COW_JUMP;
    root.position.set(x, lerp(road, this.terrain?.heightAt(x, z) ?? road, smoothstep(0, 2, away)) + jump, z);
    if (animal.walking !== 0) view.yaw = dampAngle(view.yaw, this.headingOf(animal, animal.walking), 2.2, dt);
    root.rotation.y = view.yaw;

    const step = (animal.lateral / STRIDE) * Math.PI * 2;
    const isWalking = animal.walking !== 0;
    legs.forEach((leg, i) => {
      leg.rotation.x = damp(leg.rotation.x, isWalking ? Math.sin(step + GAIT[i] * Math.PI * 2) * LEG_SWING : 0, 12, dt);
    });
    root.rotation.z = damp(root.rotation.z, isWalking ? Math.sin(step) * WADDLE : 0, 12, dt);
    // 走路時頭隨步伐輕點，休息時低頭吃草
    head.rotation.x = damp(head.rotation.x, animal.startled > 0 ? -0.35 : isWalking ? 0.12 + Math.sin(step * 2) * 0.05 : 0.6 + Math.sin(time * 1.7) * 0.06, animal.startled > 0 ? 14 : 3, dt);
    tail.rotation.z = Math.sin(time * 2.3) * 0.28;
    tail.rotation.x = 0.12;
    for (const { side, leaf, edge } of gates) {
      const gap = Math.abs(animal.lateral * side - edge);
      leaf.rotation.y = (this.closedYaw.get(leaf) ?? 0) - side * GATE_OPEN * (1 - smoothstep(GATE_NEAR, GATE_FAR, gap));
    }
  }

  /** 挖土時持續噴出土塊與塵土，探頭瞬間再噴一大把。 */
  private digUp(view: GroundhogView, dt: number, viewer: Vector3): void {
    const { animal } = view;
    const isDigging = animal.mound > 0 && animal.raised === 0 && view.risen === 0;
    const isPopping = animal.raised > 0 && view.risen === 0;
    if (animal.mound === 0) view.risen = 0;
    else if (animal.raised > 0) view.risen += dt;
    view.pending = isDigging ? view.pending + DIG_RATE * dt : 0;
    const count = isPopping && dt > 0 ? POP_BURST : Math.floor(view.pending);
    view.pending = Math.max(0, view.pending - count);
    if (Math.hypot(animal.x - viewer.x, animal.z - viewer.z) > DIRT_RANGE) return;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const out = 0.5 + Math.random() * 2;
      const [x, y, z] = [animal.x, animal.y + 0.3, animal.z];
      const [vx, vz] = [Math.cos(angle) * out, Math.sin(angle) * out];
      this.particles.emitSmoke({ x, y, z, vx, vy: 6 + Math.random() * 3.5, vz, life: 1.1, size: 0.45 + Math.random() * 0.45, color: DIRT_COLORS[i % DIRT_COLORS.length], gravity: 15 });
      if (i % 3 === 0) this.particles.emitSmoke({ x, y, z, vx: vx * 1.3, vy: 2.6, vz: vz * 1.3, life: 1.1, size: 1.2, grow: 2.4, color: DUST_COLOR, alpha: 0.6, drag: 1.5 });
    }
  }

  private updateGroundhog(view: GroundhogView, dt: number, time: number, viewer: Vector3): void {
    const { animal, hog, mound } = view;
    this.digUp(view, dt, viewer);
    mound.visible = animal.mound > 0;
    hog.visible = animal.raised > 0;
    if (!mound.visible) return;
    const facing = animal.ribbon.yawAt(animal.s) + Math.PI;
    // 探頭前土堆會抖動
    const shake = animal.raised === 0 && view.risen === 0 ? Math.sin(time * 38) * 0.05 : 0;
    mound.position.set(animal.x, animal.y, animal.z);
    mound.scale.set(animal.mound * (1 + shake), clamp(animal.mound + shake * 2, 0.01, 2), animal.mound * (1 - shake));
    const hop = Math.sin(clamp(view.risen / HOP_TIME, 0, 1) * Math.PI) * HOP_HEIGHT;
    hog.position.set(animal.x, animal.y + (0.08 - (1 - animal.raised) * 0.68) * GROUNDHOG_SCALE + hop, animal.z);
    // 左右張望
    hog.rotation.y = facing + Math.sin(time * 1.9 + animal.s) * 0.55;
  }
}
