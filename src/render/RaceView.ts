import { Color, Group, Scene, type Texture, type WebGLRenderTarget } from 'three';
import { Rng } from '../core/Rng';
import { damp } from '../core/math';
import { TUNING } from '../sim/kart/tuning';
import type { RaceWorld } from '../sim/race/RaceWorld';
import { CameraRig } from './CameraRig';
import { Lighting } from './environment/Lighting';
import { RoadField } from './environment/RoadField';
import { Sky } from './environment/Sky';
import { Terrain } from './environment/Terrain';
import { Water } from './environment/Water';
import { bindEventEffects } from './fx/EventEffects';
import { Particles } from './fx/Particles';
import { SkidMarks } from './fx/SkidMarks';
import { disposeTree } from './geometry';
import { ItemViews } from './items/ItemViews';
import { KartView } from './kart/KartView';
import { SCENERY, type SceneryUpdate } from './scenery';
import { windTime } from './scenery/wind';
import type { Stage } from './Stage';
import { createNoiseNormalTexture } from './textures';
import { createBarriers } from './track/Barriers';
import { createRoads } from './track/RoadMesh';
import { TrackProps } from './track/TrackProps';

/** 一場比賽的完整畫面。只讀取 RaceWorld，不會修改任何模擬狀態。 */
export class RaceView {
  readonly scene = new Scene();
  readonly cameraRig: CameraRig;
  readonly karts: readonly KartView[];
  /** 鏡頭跟隨的車輛編號。 */
  focus: number;
  private readonly sky: Sky;
  private readonly lighting: Lighting;
  private readonly water: Water | null;
  private readonly props: TrackProps;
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

  constructor(private readonly stage: Stage, world: RaceWorld) {
    const { track } = world;
    const { theme } = track.def;
    const { quality } = stage;
    this.noise = createNoiseNormalTexture(5);
    this.sky = new Sky(theme);
    this.environment = this.sky.bakeEnvironment(stage.renderer);
    this.scene.environment = this.environment.texture;
    this.lighting = new Lighting(this.scene, theme, quality);

    const field = new RoadField(track);
    const terrain = theme.id === 'neon' ? null : new Terrain(theme, field, this.noise);
    if (terrain) this.scene.add(terrain.mesh);
    this.water = terrain && theme.id === 'coral' ? new Water(theme, terrain, this.noise) : null;
    if (this.water) this.scene.add(this.water.mesh);
    this.scene.add(this.sky.mesh, createRoads(track, theme, this.noise), createBarriers(track, theme));
    this.props = new TrackProps(track, theme);
    this.scene.add(this.props.group);
    const scenery = new Group();
    this.scene.add(scenery);
    this.updateScenery = SCENERY[theme.id]({ group: scenery, track, theme, terrain, field, quality, rng: new Rng(20) });

    this.particles = new Particles(this.scene, quality.particles);
    this.skids = new SkidMarks(this.scene);
    this.karts = world.karts.map((kart) => new KartView(kart, this.scene, this.particles, this.skids));
    const dust = new Color(theme.ground).lerp(new Color('#ffffff'), 0.15);
    this.karts.forEach((view) => {
      view.dustColor = dust;
    });
    this.items = new ItemViews(world, this.scene, theme, this.particles);
    this.cameraRig = new CameraRig(stage.camera, track);
    this.focus = world.player?.id ?? 0;
    this.unbindEffects = bindEventEffects({
      world, views: this.karts, particles: this.particles, camera: this.cameraRig,
      flash: (amount) => {
        this.flash = amount;
      },
    });
    stage.setScene(this.scene, theme.exposure, theme.bloom);
  }

  /** dt 為 0 時畫面靜止（暫停）。 */
  update(alpha: number, dt: number): void {
    this.time += dt;
    windTime.value = this.time;
    for (const view of this.karts) view.update(alpha, dt, this.time);
    this.items.update(alpha, dt, this.time);
    this.props.update(this.time);
    this.updateScenery(this.time);
    this.sky.update(this.time);
    this.water?.update(this.time);
    this.particles.update(dt);
    this.skids.update(dt);

    const view = this.karts[this.focus];
    this.cameraRig.update(view.kart, view, alpha, dt);
    const p = view.root.position;
    this.lighting.focus(p.x + Math.sin(view.yaw) * 22, p.y, p.z + Math.cos(view.yaw) * 22);
    this.updateScreenEffects(dt);
  }

  private updateScreenEffects(dt: number): void {
    const { kart } = this.karts[this.focus];
    const chasing = this.cameraRig.mode === 'chase';
    const boosting = kart.boostTime > 0 || kart.comet > 0;
    const target = chasing && !this.cameraRig.lookBack ? (boosting ? 1 : Math.max(0, kart.speed / TUNING.topSpeed - 0.92) * 0.8) : 0;
    this.speedStrength = damp(this.speedStrength, target, boosting ? 8 : 3.5, dt);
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
