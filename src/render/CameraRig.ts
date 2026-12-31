import { Vector3, type PerspectiveCamera } from 'three';
import { clamp, damp, dampAngle, lerp, lerpAngle } from '../core/math';
import type { Kart } from '../sim/kart/Kart';
import { TUNING } from '../sim/kart/tuning';
import type { Track } from '../sim/track/Track';
import type { KartView } from './kart/KartView';
import type { RoadRoll } from './track/RoadRoll';

export type CameraMode = 'chase' | 'intro' | 'orbit' | 'tv';

const BASE_FOV = 64;
const BOOST_FOV = 15;
const DISTANCE = 6.1;
const HEIGHT = 2.95;
const LOOK_HEIGHT = 1.35;
const TV_SWITCH_DISTANCE = 75;
const PORTRAIT_FOV_BONUS = 16;
/** 結算時車輛離畫面中心的距離（1 為畫面邊緣）：橫放往左、直放往上，讓出名次表的位置。 */
const ASIDE_LEFT = 0.54;
const ASIDE_UP = 0.56;
/** 直放時車輛占滿寬度，結算時稍微拉遠。 */
const ORBIT_DISTANCE = 5.6;
const PORTRAIT_ASIDE_DISTANCE = 7.6;
const ASIDE_RATE = 3;

/** 追尾、開場巡禮、完賽環繞與展示賽四種鏡頭。 */
export class CameraRig {
  mode: CameraMode = 'chase';
  lookBack = false;
  /** 結算畫面出現時設為 true，把車輛移到名次表旁邊。 */
  aside = false;
  private asideAmount = 0;
  private yaw = 0;
  private fov = BASE_FOV;
  private y = 0;
  private side = 0;
  private distance = DISTANCE;
  private trauma = 0;
  private modeTime = 0;
  private snapped = false;
  private readonly tvSpot = new Vector3();
  private readonly look = new Vector3();
  /** 鏡頭在平路座標下的位置，供遮擋判斷使用。 */
  readonly flatPosition = new Vector3();
  private hasTvSpot = false;

  constructor(private readonly camera: PerspectiveCamera, private readonly track: Track, private readonly roll: RoadRoll | null = null) {}

  setMode(mode: CameraMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.modeTime = 0;
    this.snapped = false;
    this.hasTvSpot = false;
  }

  /** 立即對齊目標，用於開場與重生。 */
  snap(): void {
    this.snapped = false;
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(kart: Kart, view: KartView, alpha: number, dt: number): void {
    this.modeTime += dt;
    // 路邊機位拍不到翻滾中的車，改用環繞鏡頭
    const rolling = this.roll?.contains(kart.cursor.ribbon, kart.cursor.s) ?? false;
    const mode = this.mode === 'tv' && rolling ? 'orbit' : this.mode;
    if (mode === 'intro') this.updateIntro();
    else if (mode === 'orbit') this.updateOrbit(view, dt);
    else if (mode === 'tv') this.updateTv(view);
    else this.updateChase(kart, view, alpha, dt);
    if (rolling) this.hasTvSpot = false;
    this.applyShake(dt);
    this.flatPosition.copy(this.camera.position);
    if (mode === 'chase' || mode === 'orbit') this.roll?.carry(this.camera);
  }

  private updateChase(kart: Kart, view: KartView, alpha: number, dt: number): void {
    const target = view.root.position;
    const heading = kart.spinTime > 0 ? kart.moveYaw : lerpAngle(kart.moveYaw, view.yaw, 0.72);
    const boost = kart.comet > 0 ? 1.35 : kart.boostTime > 0 ? 1 : kart.prism > 0 ? 0.4 : 0;
    const speedRatio = clamp(kart.speed / TUNING.topSpeed, 0, 1.4);
    if (!this.snapped) {
      this.snapped = true;
      this.yaw = heading;
      this.y = target.y;
      this.fov = BASE_FOV;
      this.distance = DISTANCE;
      this.side = 0;
    }
    this.yaw = dampAngle(this.yaw, heading, kart.driftDir !== 0 ? 5 : 7.5, dt);
    // 高度平滑：小跳不晃動，大落差仍跟得上
    const wantedY = kart.hopping ? this.y : lerp(kart.prevY, kart.y, alpha);
    this.y = damp(this.y, wantedY, kart.grounded ? 14 : 7, dt);
    this.side = damp(this.side, -kart.driftDir * 0.75 - kart.steer * 0.25, 3.5, dt);
    this.distance = damp(this.distance, DISTANCE + speedRatio * 0.5 + boost * 0.75, 4, dt);
    this.fov = damp(this.fov, BASE_FOV + speedRatio * 5 + boost * BOOST_FOV, boost > 0 ? 7 : 3, dt);

    const yaw = this.lookBack ? this.yaw + Math.PI : this.yaw;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const rightX = -cos;
    const rightZ = sin;
    this.camera.position.set(
      target.x - sin * this.distance + rightX * this.side,
      this.y + HEIGHT,
      target.z - cos * this.distance + rightZ * this.side,
    );
    this.look.set(target.x + sin * 5, this.y + LOOK_HEIGHT, target.z + cos * 5);
    this.camera.lookAt(this.look);
    this.setFov(this.fov);
  }

  /** 開場沿賽道倒退巡禮，帶玩家認識場景。 */
  private updateIntro(): void {
    const { main } = this.track;
    const shot = Math.floor(this.modeTime / 2.6) % 3;
    const t = (this.modeTime % 2.6) / 2.6;
    const starts = [0.36, 0.68, 0.955];
    const s = main.length * starts[shot] + t * 26;
    const side = shot === 1 ? -1 : 1;
    main.pointAt(s, side * (12 - t * 7), this.camera.position);
    this.camera.position.y += lerp(13, 6, t) + (shot === 0 ? 7 : 0);
    main.pointAt(s + 46, 0, this.look);
    this.look.y += 2;
    this.camera.lookAt(this.look);
    this.setFov(56);
  }

  private updateOrbit(view: KartView, dt: number): void {
    const target = view.root.position;
    const angle = view.yaw + 0.7 + this.modeTime * 0.35;
    const p = this.camera.position;
    this.asideAmount = damp(this.asideAmount, this.aside ? 1 : 0, ASIDE_RATE, dt);
    const distance = lerp(ORBIT_DISTANCE, this.camera.aspect < 1 ? PORTRAIT_ASIDE_DISTANCE : ORBIT_DISTANCE, this.asideAmount);
    p.set(target.x + Math.sin(angle) * distance, target.y + 2.1, target.z + Math.cos(angle) * distance);
    this.look.set(target.x, target.y + 0.95, target.z);
    this.camera.lookAt(this.look);
    this.setFov(52);
    this.turnAside(this.asideAmount);
  }

  /** 轉動鏡頭，使原本在正中央的車輛移到畫面的一側。 */
  private turnAside(amount: number): void {
    const { camera } = this;
    const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
    if (camera.aspect < 1) camera.rotateX(-Math.atan(ASIDE_UP * amount * halfHeight));
    else camera.rotateY(-Math.atan(ASIDE_LEFT * amount * halfHeight * camera.aspect));
  }

  /** 路邊固定機位，車輛遠離後切換到下一個位置。 */
  private updateTv(view: KartView): void {
    const target = view.root.position;
    const tooFar = this.tvSpot.distanceTo(target) > TV_SWITCH_DISTANCE;
    if (!this.hasTvSpot || tooFar) {
      // 機位架在車輛所在的路線旁，才不會被上層的橋面擋住
      const { ribbon, s } = view.kart.cursor;
      const wanted = ribbon.wrapS(s + 48);
      const ahead = this.roll?.contains(ribbon, wanted) ? this.roll.from : wanted;
      const i = ribbon.indexAt(ahead);
      const side = Math.random() < 0.5 ? 1 : -1;
      ribbon.pointAt(ahead, side * (ribbon.hw[i] + ribbon.shoulder - 1), this.tvSpot);
      this.tvSpot.y += 2 + Math.random() * 3.5;
      this.hasTvSpot = true;
    }
    this.camera.position.copy(this.tvSpot);
    this.look.set(target.x, target.y + 1, target.z);
    this.camera.lookAt(this.look);
    this.setFov(clamp(1500 / Math.max(14, this.tvSpot.distanceTo(target)), 26, 66));
  }

  private setFov(fov: number): void {
    // 直式畫面加寬視野，避免看不到彎道
    const wanted = Math.min(100, fov + (this.camera.aspect < 1 ? PORTRAIT_FOV_BONUS : 0));
    if (Math.abs(this.camera.fov - wanted) < 0.01) return;
    this.camera.fov = wanted;
    this.camera.updateProjectionMatrix();
  }

  private applyShake(dt: number): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    if (this.trauma <= 0) return;
    const power = this.trauma * this.trauma;
    this.camera.position.x += (Math.random() - 0.5) * power * 0.55;
    this.camera.position.y += (Math.random() - 0.5) * power * 0.55;
    this.camera.rotation.z += (Math.random() - 0.5) * power * 0.05;
  }
}
