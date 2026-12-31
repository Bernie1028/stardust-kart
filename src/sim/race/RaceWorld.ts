import { EventBus } from '../../core/EventBus';
import { isSameLevel } from '../track/level';
import { loopDelta } from '../../core/math';
import { Rng } from '../../core/Rng';
import type { CharacterDef, DifficultyDef, TrackDef } from '../../data/types';
import { AiDriver } from '../ai/AiDriver';
import type { SimEvent } from '../events';
import type { Entity, EntityKind } from '../items/entities';
import { updateEntities, updateKartItems } from '../items/ItemSystem';
import type { KartContext } from '../kart/context';
import { resolveKartCollisions, updateDraft } from '../kart/interactions';
import { Kart, neutralInput, type KartInput } from '../kart/Kart';
import { stepKart } from '../kart/physics';
import { applyBoost } from '../kart/status';
import { TUNING } from '../kart/tuning';
import { Track } from '../track/Track';
import { createGearGates, updateGearGates, type GearGate } from './gearGate';
import { createHammers, updateHammers, type Hammer } from './hammers';
import { Animals } from './animals';
import { createHazards, createPickups, updateHazards, updatePickups, type Hazard, type Pickup } from './pickups';
import { estimateFinishTime, updateStandings } from './standings';

export type RaceMode = 'race' | 'timeTrial';
export type RacePhase = 'countdown' | 'racing' | 'finished';

export interface RaceSetup {
  readonly track: TrackDef;
  readonly difficulty: DifficultyDef;
  /** 依起跑順位排列。 */
  readonly grid: readonly CharacterDef[];
  /** 玩家在 grid 中的索引；-1 代表全 AI 展示賽。 */
  readonly playerIndex: number;
  readonly mode: RaceMode;
  readonly seed: number;
}

export interface RaceResult {
  readonly kart: number;
  readonly character: CharacterDef;
  readonly rank: number;
  readonly time: number;
  readonly bestLap: number;
  readonly isPlayer: boolean;
}

export const COUNTDOWN_TIME = 3.6;
const GRID_ROW_GAP = 5.5;
const GRID_START_OFFSET = 7;
const TIME_TRIAL_TURBOS = 3;
const THREAT_RANGE = 28;
const WRONG_WAY_ANGLE = -0.35;

/** 一場比賽的完整模擬。不依賴畫面、音訊或瀏覽器，可在 Node 中直接執行。 */
export class RaceWorld implements KartContext {
  readonly events = new EventBus<SimEvent>();
  readonly rng: Rng;
  readonly track: Track;
  readonly karts: readonly Kart[];
  readonly player: Kart | null;
  readonly pickups: readonly Pickup[];
  readonly hazards: readonly Hazard[];
  readonly hammers: readonly Hammer[];
  readonly gearGates: readonly GearGate[];
  readonly animals: Animals;
  readonly raceLength: number;
  readonly speedScale: number;
  entities: Entity[] = [];
  phase: RacePhase = 'countdown';
  countdown = COUNTDOWN_TIME;
  time = 0;

  private readonly drivers: readonly AiDriver[];
  private readonly inputs: readonly KartInput[];
  private readonly order: Kart[];
  private nextEntityId = 1;

  constructor(readonly setup: RaceSetup) {
    this.rng = new Rng(setup.seed);
    this.track = new Track(setup.track);
    this.raceLength = this.track.length * setup.track.laps;
    this.speedScale = setup.difficulty.speedScale;
    this.karts = setup.grid.map((character, id) => new Kart({ id, character, isPlayer: id === setup.playerIndex }, this.track));
    this.player = this.karts[setup.playerIndex] ?? null;
    this.drivers = this.karts.map((kart) => new AiDriver(kart, this, setup.difficulty));
    this.inputs = this.karts.map(neutralInput);
    this.order = [...this.karts];
    this.pickups = setup.mode === 'timeTrial' ? createPickups(this.track).filter((p) => p.kind === 'coin') : createPickups(this.track);
    this.hazards = createHazards(this.track);
    this.hammers = createHammers(this.track);
    this.gearGates = createGearGates(this.track);
    this.animals = new Animals(this.track, setup.mode === 'timeTrial' ? 0 : setup.seed);
    this.placeOnGrid();
    if (setup.mode === 'timeTrial') this.player?.items.push({ id: 'turbo3', uses: TIME_TRIAL_TURBOS });
    updateHazards(this);
    updateStandings(this.order);
  }

  /** 推進一個固定步長。playerInput 只影響玩家車輛。 */
  step(dt: number, playerInput: KartInput): void {
    for (const kart of this.karts) kart.savePrevious();
    if (this.phase === 'countdown') {
      this.stepCountdown(dt, playerInput);
      return;
    }
    this.time += dt;
    updateHazards(this);
    updateHammers(this);
    for (const kart of this.karts) {
      const input = this.inputFor(kart, playerInput, dt);
      updateKartItems(kart, input, this, dt);
      updateDraft(kart, this.karts, this, dt);
      stepKart(kart, input, this, dt);
    }
    resolveKartCollisions(this.karts, this);
    updateGearGates(this);
    this.animals.update(this, dt);
    updateEntities(this, dt);
    updatePickups(this, dt);
    for (const kart of this.karts) this.updateProgress(kart, dt);
    updateStandings(this.order);
    if (this.phase === 'racing' && this.isRaceOver()) this.phase = 'finished';
  }

  /** 目前名次順序。 */
  get standings(): readonly Kart[] {
    return this.order;
  }

  results(): RaceResult[] {
    return this.karts
      .map((kart) => ({ kart, time: estimateFinishTime(kart, this.raceLength, this.time) }))
      .sort((a, b) => a.time - b.time)
      .map(({ kart, time }, i) => ({
        kart: kart.id, character: kart.character, rank: i + 1, time, bestLap: kart.bestLap, isPlayer: kart.isPlayer,
      }));
  }

  spawnEntity(kind: EntityKind, owner: Kart, x: number, y: number, z: number): Entity {
    const cursor = { ...owner.cursor };
    this.track.updateCursor(cursor, x, y, z);
    const entity: Entity = {
      id: this.nextEntityId++, kind, owner: owner.id, cursor, x, y, z, prevX: x, prevY: y, prevZ: z,
      vx: 0, vy: 0, vz: 0, age: 0, life: 10, bounces: 0, grounded: true, target: -1, dead: false,
    };
    this.entities.push(entity);
    return entity;
  }

  removeDeadEntities(): void {
    if (this.entities.some((e) => e.dead)) this.entities = this.entities.filter((e) => !e.dead);
  }

  kartAhead(kart: Kart, range: number): Kart | null {
    return this.nearest(kart, 0, range);
  }

  kartBehind(kart: Kart, range: number): Kart | null {
    return this.nearest(kart, -range, 0);
  }

  /** 是否有投射物正在接近這輛車。 */
  isThreatened(kart: Kart): boolean {
    return this.threatDistance(kart) < THREAT_RANGE;
  }

  /** 最近的來襲追蹤物距離，沒有則為 Infinity；HUD 警示也使用它。 */
  threatDistance(kart: Kart): number {
    let nearest = Infinity;
    for (const e of this.entities) {
      if (e.owner === kart.id || e.kind === 'slime' || e.kind === 'bomb') continue;
      if (e.kind === 'seeker' && e.target !== kart.id) continue;
      // 追蹤蜂會飛上來，其他投射物留在自己那一層
      if (e.kind !== 'seeker' && !isSameLevel(e, kart)) continue;
      const dx = kart.x - e.x;
      const dz = kart.z - e.z;
      if (dx * e.vx + dz * e.vz <= 0) continue;
      nearest = Math.min(nearest, Math.hypot(dx, dz));
    }
    return nearest;
  }

  private nearest(kart: Kart, minGap: number, maxGap: number): Kart | null {
    let best: Kart | null = null;
    let bestGap = Infinity;
    for (const other of this.karts) {
      if (other === kart || other.finished) continue;
      const gap = other.progress - kart.progress;
      if (gap < minGap || gap > maxGap || Math.abs(gap) >= bestGap) continue;
      best = other;
      bestGap = Math.abs(gap);
    }
    return best;
  }

  private inputFor(kart: Kart, playerInput: KartInput, dt: number): KartInput {
    const aiControlled = !kart.isPlayer || kart.finished || kart.comet > 0;
    if (!aiControlled) return playerInput;
    const input = this.inputs[kart.id];
    this.drivers[kart.id].think(input, dt);
    return input;
  }

  private stepCountdown(dt: number, playerInput: KartInput): void {
    const before = Math.ceil(this.countdown);
    this.countdown -= dt;
    const after = Math.ceil(this.countdown);
    if (after < before && after >= 1 && after <= 3) this.events.emit({ type: 'countdown', value: after });
    if (this.player) this.player.throttleHeld = playerInput.throttle > 0.1 ? this.player.throttleHeld + dt : 0;
    if (this.countdown > 0) return;
    this.phase = 'racing';
    this.events.emit({ type: 'go' });
    for (const kart of this.karts) this.launch(kart);
  }

  /** 起跑加速判定：玩家看油門時機，AI 依技術擲骰。 */
  private launch(kart: Kart): void {
    const [min, max] = TUNING.startWindow;
    const [perfectMin, perfectMax] = TUNING.startPerfect;
    if (!kart.isPlayer) {
      if (this.rng.chance(this.setup.difficulty.aiSkill * 0.7)) applyBoost(kart, 'start', TUNING.startBoost * this.rng.range(0.4, 0.9), this);
      return;
    }
    const held = kart.throttleHeld;
    if (held >= perfectMin && held <= perfectMax) applyBoost(kart, 'start', TUNING.startBoost, this, 1.05);
    else if (held >= min && held <= max) applyBoost(kart, 'start', TUNING.startBoost * 0.5, this);
    else if (held > max) {
      kart.stall = TUNING.stallTime;
      this.events.emit({ type: 'stall', kart: kart.id });
    }
  }

  private placeOnGrid(): void {
    const point = { x: 0, y: 0, z: 0 };
    this.karts.forEach((kart, i) => {
      const s = this.track.length - GRID_START_OFFSET - i * (GRID_ROW_GAP / 2);
      const lateral = (i % 2 === 0 ? -1 : 1) * 3.2;
      this.track.main.pointAt(s, lateral, point);
      kart.place(point.x, point.y, point.z, this.track.main.yawAt(s));
      this.track.copyCursor(this.track.createCursor(point.x, point.z), kart.cursor);
      kart.lap = -1;
      kart.progress = kart.cursor.mainS - this.track.length;
      kart.bestProgress = kart.progress;
    });
  }

  private updateProgress(kart: Kart, dt: number): void {
    if (kart.finished) return;
    const length = this.track.length;
    const previousS = kart.progress - kart.lap * length;
    const delta = loopDelta(previousS, kart.cursor.mainS, length);
    kart.progress += delta;
    kart.lap = Math.floor(kart.progress / length);
    this.updateWrongWay(kart, dt);

    const lapsBefore = Math.max(0, Math.floor(kart.bestProgress / length));
    kart.bestProgress = Math.max(kart.bestProgress, kart.progress);
    const lapsAfter = Math.max(0, Math.floor(kart.bestProgress / length));
    if (lapsAfter > lapsBefore) this.completeLap(kart, lapsAfter);
  }

  private completeLap(kart: Kart, lap: number): void {
    const lapTime = this.time - kart.lapStart;
    kart.lapStart = this.time;
    kart.bestLap = Math.min(kart.bestLap, lapTime);
    if (lap < this.setup.track.laps) {
      this.events.emit({ type: 'lap', kart: kart.id, lap, time: lapTime });
      return;
    }
    kart.finished = true;
    kart.finishTime = this.time;
    updateStandings(this.order);
    this.events.emit({ type: 'finish', kart: kart.id, rank: kart.rank, time: kart.finishTime });
  }

  private updateWrongWay(kart: Kart, dt: number): void {
    const { ribbon, index } = kart.cursor;
    const facing = Math.sin(kart.yaw) * ribbon.tx[index] + Math.cos(kart.yaw) * ribbon.tz[index];
    kart.wrongWay = facing < WRONG_WAY_ANGLE && kart.speed > 3 && kart.spinTime <= 0 ? kart.wrongWay + dt : 0;
  }

  private isRaceOver(): boolean {
    return this.player ? this.player.finished : this.karts.every((kart) => kart.finished);
  }
}
