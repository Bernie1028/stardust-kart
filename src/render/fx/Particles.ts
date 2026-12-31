import {
  AdditiveBlending, BufferAttribute, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, Vector3, type Scene,
} from 'three';
import type { RoadRoll } from '../track/RoadRoll';

export interface ParticleSpawn {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  life: number;
  size: number;
  /** 生命結束時的大小倍率。 */
  grow?: number;
  color: Color;
  alpha?: number;
  gravity?: number;
  drag?: number;
  /** 依速度拉長，用於火花。 */
  stretch?: number;
}

/** 煙塵深度往鏡頭移近的距離，為粒子大小的倍率。 */
const SMOKE_LEAN = 0.8;

const VERTEX = /* glsl */ `
#define NEAR 0.35
attribute vec3 aOffset; attribute vec4 aColor; attribute vec4 aMotion;
uniform float uLean;
varying vec2 vUv; varying vec4 vColor; varying vec3 vAt;
void main() {
  vUv = uv; vColor = aColor; vAt = aOffset;
  vec4 center = viewMatrix * vec4(aOffset, 1.0);
  vec2 corner = position.xy * aMotion.w;
  vec3 velocity = mat3(viewMatrix) * aMotion.xyz;
  // 透視下的移動方向：朝鏡頭飛來的火花會由畫面中心往外拉長，而不是一個圓點
  vec2 slide = velocity.xy - center.xy * velocity.z / min(center.z, -0.5);
  float speed = min(length(slide), 9.0);
  if (speed > 0.01) {
    vec2 dir = normalize(slide);
    // 只旋轉不鏡射，否則會變成背面而不顯示
    corner = dir * corner.y * (1.0 + speed) + vec2(dir.y, -dir.x) * corner.x / (1.0 + speed * 0.4);
  }
  center.xy += corner;
  gl_Position = projectionMatrix * center;
  // NEAR 略遠於鏡頭近平面，超過就會整片消失
  // 只把深度往鏡頭移近，貼地的煙塵才不會被路面切出一條直線
  vec4 nearer = projectionMatrix * vec4(center.xy, min(center.z + aMotion.w * uLean, -NEAR), 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv; varying vec4 vColor;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float shape = smoothstep(1.0, 0.0, d);
  gl_FragColor = vec4(vColor.rgb, vColor.a * shape * shape);
  if (gl_FragColor.a < 0.004) discard;
}`;

/** 帶翻騰細節的煙塵：邊緣先散開，頂部受光、底部較暗。以粒子位置取樣雜訊，移動時內部會跟著流動。 */
const SMOKE_FRAGMENT = /* glsl */ `
varying vec2 vUv; varying vec4 vColor; varying vec3 vAt;
float smokeHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float smokeNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(smokeHash(i), smokeHash(i + vec2(1, 0)), f.x), mix(smokeHash(i + vec2(0, 1)), smokeHash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 at = vUv * 2.0 - 1.0;
  float d = length(at);
  vec2 q = at * 1.5 + vAt.xz * 0.8 + vAt.y * 0.6;
  float body = smokeNoise(q) * 0.6 + smokeNoise(q * 2.3 + 7.0) * 0.4;
  float shape = smoothstep(0.0, 0.7, (1.0 - d) + (body - 0.5) * 1.1) * smoothstep(1.0, 0.6, d);
  float light = 0.78 + 0.3 * at.y + (body - 0.5) * 0.5;
  gl_FragColor = vec4(vColor.rgb * light, vColor.a * shape);
  if (gl_FragColor.a < 0.004) discard;
}`;

/** 固定容量的粒子池：不配置記憶體，單一 draw call。 */
class ParticlePool {
  readonly mesh: Mesh;
  private readonly geometry = new InstancedBufferGeometry();
  private readonly offset: InstancedBufferAttribute;
  private readonly color: InstancedBufferAttribute;
  private readonly motion: InstancedBufferAttribute;
  /** 每顆粒子的狀態：vx, vy, vz, age, life, size, grow, alpha, drag, stretch, 重力的 x, y, z */
  private readonly state: Float32Array;
  private count = 0;
  private readonly position = new Vector3();
  private readonly velocity = new Vector3();
  private readonly gravity = new Vector3();
  private static readonly STRIDE = 13;

  constructor(private readonly capacity: number, additive: boolean, fragmentShader = FRAGMENT) {
    const plane = new PlaneGeometry(1, 1);
    this.geometry.index = plane.index;
    this.geometry.setAttribute('position', plane.getAttribute('position') as BufferAttribute);
    this.geometry.setAttribute('uv', plane.getAttribute('uv') as BufferAttribute);
    const attribute = (size: number): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    this.offset = attribute(3);
    this.color = attribute(4);
    this.motion = attribute(4);
    this.geometry.setAttribute('aOffset', this.offset);
    this.geometry.setAttribute('aColor', this.color);
    this.geometry.setAttribute('aMotion', this.motion);
    this.state = new Float32Array(capacity * ParticlePool.STRIDE);
    this.mesh = new Mesh(this.geometry, new ShaderMaterial({
      uniforms: { uLean: { value: additive ? 0 : SMOKE_LEAN } }, vertexShader: VERTEX, fragmentShader, transparent: true, depthWrite: false, blending: additive ? AdditiveBlending : NormalBlending,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 21 : 20;
  }

  /** frame 不為 null 時，位置、速度與重力方向一併轉到翻滾路面上。 */
  spawn(p: ParticleSpawn, frame: Matrix4 | null): void {
    if (this.count >= this.capacity) return;
    const { position, velocity, gravity } = this;
    position.set(p.x, p.y, p.z);
    velocity.set(p.vx ?? 0, p.vy ?? 0, p.vz ?? 0);
    gravity.set(0, -(p.gravity ?? 0), 0);
    if (frame) {
      velocity.add(position).applyMatrix4(frame);
      gravity.add(position).applyMatrix4(frame);
      position.applyMatrix4(frame);
      velocity.sub(position);
      gravity.sub(position);
    }
    const i = this.count++;
    this.offset.setXYZ(i, position.x, position.y, position.z);
    this.color.setXYZW(i, p.color.r, p.color.g, p.color.b, p.alpha ?? 1);
    this.motion.setXYZW(i, 0, 0, 0, p.size);
    this.state.set([
      velocity.x, velocity.y, velocity.z, 0, p.life, p.size, p.grow ?? 1, p.alpha ?? 1, p.drag ?? 0, p.stretch ?? 0, gravity.x, gravity.y, gravity.z,
    ], i * ParticlePool.STRIDE);
  }

  update(dt: number): void {
    const { state } = this;
    const S = ParticlePool.STRIDE;
    const offset = this.offset.array as Float32Array;
    const color = this.color.array as Float32Array;
    const motion = this.motion.array as Float32Array;
    for (let i = 0; i < this.count; i++) {
      let o = i * S;
      state[o + 3] += dt;
      if (state[o + 3] >= state[o + 4]) {
        // 以最後一顆填補空位，維持緊密排列
        const last = --this.count;
        if (last !== i) {
          state.copyWithin(o, last * S, last * S + S);
          offset.copyWithin(i * 3, last * 3, last * 3 + 3);
          color.copyWithin(i * 4, last * 4, last * 4 + 4);
          i--;
        }
        continue;
      }
      o = i * S;
      const slow = Math.exp(-state[o + 8] * dt);
      for (let k = 0; k < 3; k++) state[o + k] = state[o + k] * slow + state[o + 10 + k] * dt;
      offset[i * 3] += state[o] * dt;
      offset[i * 3 + 1] += state[o + 1] * dt;
      offset[i * 3 + 2] += state[o + 2] * dt;
      const t = state[o + 3] / state[o + 4];
      const stretch = state[o + 9];
      motion[i * 4] = state[o] * stretch;
      motion[i * 4 + 1] = state[o + 1] * stretch;
      motion[i * 4 + 2] = state[o + 2] * stretch;
      motion[i * 4 + 3] = state[o + 5] * (1 + (state[o + 6] - 1) * t);
      color[i * 4 + 3] = state[o + 7] * (1 - t * t);
    }
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    this.offset.needsUpdate = true;
    this.color.needsUpdate = true;
    this.motion.needsUpdate = true;
  }
}

/** 對外的粒子介面：發光類（火花、火焰）與煙塵類分開繪製。 */
export class Particles {
  private readonly glow: ParticlePool;
  private readonly smoke: ParticlePool;
  private readonly frame = new Matrix4();

  constructor(scene: Scene, capacity: number, private readonly roll: RoadRoll | null = null) {
    this.glow = new ParticlePool(capacity, true);
    this.smoke = new ParticlePool(Math.round(capacity * 0.6), false, SMOKE_FRAGMENT);
    scene.add(this.smoke.mesh, this.glow.mesh);
  }

  emitGlow(spawn: ParticleSpawn): void {
    this.glow.spawn(spawn, this.frameOf(spawn));
  }

  emitSmoke(spawn: ParticleSpawn): void {
    this.smoke.spawn(spawn, this.frameOf(spawn));
  }

  private frameOf({ x, y, z }: ParticleSpawn): Matrix4 | null {
    return this.roll?.frameAt(x, y, z, this.frame) ? this.frame : null;
  }

  update(dt: number): void {
    this.glow.update(dt);
    this.smoke.update(dt);
  }
}
