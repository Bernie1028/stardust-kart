import { Color, Group, Scene, Vector3, type Texture, type WebGLRenderTarget } from 'three';
import { Rng } from '../core/Rng';
import { damp } from '../core/math';
import type { RaceWorld } from '../sim/race/RaceWorld';
import { CameraRig } from './CameraRig';
import { Lighting } from './environment/Lighting';
import { RoadField } from './environment/RoadField';
import { Sky, sunDirection } from './environment/Sky';
import { Terrain } from './environment/Terrain';
import { Water } from './environment/Water';
import { bindEventEffects } from './fx/EventEffects';
import { Particles } from './fx/Particles';
import { SkidMarks } from './fx/SkidMarks';
import { speedBlur } from './fx/speedBlur';
import { disposeTree } from './geometry';
import { ItemViews } from './items/ItemViews';
import { KartView } from './kart/KartView';
import { paletteFor } from './kart/tyreSpray';
import { occlusionOpacity } from './kart/occlusion';
import { SCENERY, type SceneryUpdate } from './scenery';
import { windTime } from './scenery/wind';
import { LOOKS } from './look';
import { prefersCalm } from './motion';
import type { Stage } from './Stage';
import { THEME_TRAITS } from './traits';
import { resetAmbientMotion, updateAmbientMotion, type WakeSource } from './fx/ambient/motion';
import { createNoiseNormalTexture } from './textures';
import { bendMeshes } from './track/bendGeometry';
import { RoadRoll } from './track/RoadRoll';
import { AnimalViews } from './track/AnimalViews';
import { createBarriers } from './track/Barriers';
import { createRoads } from './track/RoadMesh';
import { MechanicProps } from './track/MechanicProps';
import { TrackProps } from './track/TrackProps';

/** 速度模糊出現與消退的快慢。 */
const BLUR_ATTACK = 8;
const BLUR_RELEASE = 3.5;
/** 玩家要求減少動態效果時，碰撞晃動的幅度。 */
const CALM_SWAY = 0.3;

/** 一場比賽的完整畫面。只讀取 RaceWorld，不會修改任何模擬狀態。 */
export class RaceView {
  readonly scene = new Scene();
  readonly cameraRig: CameraRig;
  readonly karts: readonly KartView[];
  /** 這條賽道的翻滾路段；沒有時為 null。 */
  readonly roll: RoadRoll | null;
  /** 鏡頭跟隨的車輛編號。 */
  focus: number;
  private readonly sky: Sky;
  private readonly lighting: Lighting;
  private readonly water: Water | null;
  private readonly props: TrackProps;
  private readonly mechanics: MechanicProps;
  private readonly animals: AnimalViews;
  private readonly items: ItemViews;
  private readonly particles: Particles;
  private readonly skids: SkidMarks;
  private readonly updateScenery: SceneryUpdate;
  private readonly unbindEffects: () => void;
  private readonly environment: WebGLRenderTarget;
  private readonly noise: Texture;
  private time = 0;
  private flash = 0;
  private speedStrength = 0;
  private readonly shown = new Vector3();
  private readonly wakeAt = new Vector3();

  constructor(private readonly stage: Stage, private readonly world: RaceWorld) {
    const { track } = world;
    const roll = RoadRoll.of(track);
    this.roll = roll;
    const { theme } = track.def;
    const { quality } = stage;
    const look = LOOKS[theme.id];
    const traits = THEME_TRAITS[theme.id];
    this.noise = createNoiseNormalTexture(5);
    this.sky = new Sky(theme);
    this.environment = this.sky.bakeEnvironment(stage.renderer, look);
    this.scene.environment = this.environment.texture;
    this.lighting = new Lighting(this.scene, theme, look, quality);

    const field = new RoadField(track);
    const terrain = traits.floating ? null : new Terrain(theme, field, this.noise);
    if (terrain) this.scene.add(terrain.mesh);
    this.water = terrain && theme.id === 'coral' ? new Water(theme, terrain, this.noise) : null;
    if (this.water) this.scene.add(this.water.mesh);
    const surfaces = [createRoads(track, theme, this.noise), createBarriers(track, theme)];
    this.props = new TrackProps(track, theme);
    if (roll) [...surfaces, this.props.pads].forEach((group) => bendMeshes(group, roll));
    this.scene.add(this.sky.mesh, ...surfaces);
    this.mechanics = new MechanicProps(world);
    this.scene.add(this.props.group, this.mechanics.group);
    const scenery = new Group();
    this.scene.add(scenery);
    const calm = prefersCalm();
    this.updateScenery = SCENERY[theme.id]({ group: scenery, track, roll, theme, terrain, field, quality, rng: new Rng(20), calm });

    resetAmbientMotion();
    this.particles = new Particles(this.scene, quality.particles, roll);
    this.animals = new AnimalViews(world.animals, track, terrain, this.particles);
    this.scene.add(this.animals.group);
    this.skids = new SkidMarks(this.scene, roll);
    this.karts = world.karts.map((kart) => new KartView(kart, this.scene, this.particles, this.skids, calm ? CALM_SWAY : 1, roll));
    const dust = new Color(theme.ground).lerp(new Color('#ffffff'), 0.15);
    const palette = paletteFor(theme.id, dust);
    this.karts.forEach((view) => {
      view.setGround(track, palette, quality.density);
      view.model.rim = look.rim;
    });
    this.items = new ItemViews(world, this.scene, theme, this.particles, roll);
    this.cameraRig = new CameraRig(stage.camera, track, roll);
    this.focus = world.player?.id ?? 0;
    this.unbindEffects = bindEventEffects({
      world, views: this.karts, particles: this.particles, camera: this.cameraRig, calm,
      flash: (amount) => {
        this.flash = amount;
      },
    });
    stage.setScene(this.scene, theme.exposure, theme.bloom, { look, sunDirection: sunDirection(theme) });
  }

  /** dt 為 0 時畫面靜止（暫停）。 */
  update(alpha: number, dt: number): void {
    this.time += dt;
    windTime.value = this.time;
    for (const view of this.karts) view.update(alpha, dt, this.time);
    this.items.update(alpha, dt, this.time);
    this.animals.update(alpha, dt, this.time, this.stage.camera.position);
    this.props.update(this.time);
    this.mechanics.update(this.world.time, this.time);
    this.updateScenery(this.time);
    this.sky.update(this.time);
    this.water?.update(this.time);
    this.particles.update(dt);
    this.skids.update(dt);

    const view = this.karts[this.focus];
    this.cameraRig.update(view.kart, view, alpha, dt);
    const p = view.shownAt(this.shown);
    updateAmbientMotion(this.stage.camera.position, this.karts.map((kart) => this.wakeOf(kart)), dt);
    this.lighting.focus(p.x + Math.sin(view.yaw) * 22, p.y, p.z + Math.cos(view.yaw) * 22);
    this.fadeBlockers(view, dt);
    this.updateScreenEffects(dt);
  }

  /** 氣流取畫面上的位置，翻滾路段才會跟著車走。 */
  private wakeOf(view: KartView): WakeSource {
    const { x, y, z } = view.shownAt(this.wakeAt);
    return { x, y, z, speed: view.kart.speed };
  }

  /** 追尾鏡頭與玩家之間的對手淡出，避免擋住前方。 */
  private fadeBlockers(focused: KartView, dt: number): void {
    const chasing = this.cameraRig.mode === 'chase';
    const camera = this.cameraRig.flatPosition;
    for (const view of this.karts) {
      const visible = !chasing || view === focused;
      view.fadeTo(visible ? 1 : occlusionOpacity(camera, focused.root.position, view.root.position), dt);
    }
  }

  private updateScreenEffects(dt: number): void {
    const { kart, boostKind } = this.karts[this.focus];
    const active = this.cameraRig.mode === 'chase' && !this.cameraRig.lookBack;
    const kind = kart.comet > 0 ? 'item' : boostKind;
    this.speedStrength = damp(this.speedStrength, active ? speedBlur(kind, kart.speed) : 0, kind ? BLUR_ATTACK : BLUR_RELEASE, dt);
    this.flash = damp(this.flash, 0, 6, dt);
    this.stage.speed.strength = this.speedStrength;
    this.stage.speed.flash = this.flash;
  }

  dispose(): void {
    this.unbindEffects();
    disposeTree(this.scene);
    this.lighting.dispose();
    this.environment.dispose();
    this.noise.dispose();
    this.stage.speed.strength = 0;
    this.stage.speed.flash = 0;
  }
}
