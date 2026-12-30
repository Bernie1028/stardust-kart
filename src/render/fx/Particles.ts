import {
  AdditiveBlending, BufferAttribute, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, type Scene,
} from 'three';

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

const VERTEX = /* glsl */ `
attribute vec3 aOffset; attribute vec4 aColor; attribute vec4 aMotion;
varying vec2 vUv; varying vec4 vColor;
void main() {
  vUv = uv; vColor = aColor;
  vec4 center = viewMatrix * vec4(aOffset, 1.0);
  vec2 corner = position.xy * aMotion.w;
  vec3 velocity = mat3(viewMatrix) * aMotion.xyz;
  float speed = length(velocity.xy);
  if (speed > 0.01) {
    vec2 dir = velocity.xy / speed;
    // 只旋轉不鏡射，否則會變成背面而不顯示
    corner = dir * corner.y * (1.0 + speed) + vec2(dir.y, -dir.x) * corner.x;
  }
  center.xy += corner;
  gl_Position = projectionMatrix * center;
}`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv; varying vec4 vColor;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float shape = smoothstep(1.0, 0.0, d);
  gl_FragColor = vec4(vColor.rgb, vColor.a * shape * shape);
  if (gl_FragColor.a < 0.004) discard;
}`;

/** 固定容量的粒子池：不配置記憶體，單一 draw call。 */
class ParticlePool {
  readonly mesh: Mesh;
  private readonly geometry = new InstancedBufferGeometry();
  private readonly offset: InstancedBufferAttribute;
  private readonly color: InstancedBufferAttribute;
  private readonly motion: InstancedBufferAttribute;
  /** 每顆粒子的狀態：vx, vy, vz, age, life, size, grow, alpha, gravity, drag, stretch */
  private readonly state: Float32Array;
  private count = 0;
  private static readonly STRIDE = 11;

  constructor(private readonly capacity: number, additive: boolean) {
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
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, blending: additive ? AdditiveBlending : NormalBlending,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 21 : 20;
  }

  spawn(p: ParticleSpawn): void {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    this.offset.setXYZ(i, p.x, p.y, p.z);
    this.color.setXYZW(i, p.color.r, p.color.g, p.color.b, p.alpha ?? 1);
    this.motion.setXYZW(i, 0, 0, 0, p.size);
    this.state.set([p.vx ?? 0, p.vy ?? 0, p.vz ?? 0, 0, p.life, p.size, p.grow ?? 1, p.alpha ?? 1, p.gravity ?? 0, p.drag ?? 0, p.stretch ?? 0], i * ParticlePool.STRIDE);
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
      const slow = Math.exp(-state[o + 9] * dt);
      state[o] *= slow;
      state[o + 1] = state[o + 1] * slow - state[o + 8] * dt;
      state[o + 2] *= slow;
      offset[i * 3] += state[o] * dt;
      offset[i * 3 + 1] += state[o + 1] * dt;
      offset[i * 3 + 2] += state[o + 2] * dt;
      const t = state[o + 3] / state[o + 4];
      const stretch = state[o + 10];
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

  constructor(scene: Scene, capacity: number) {
    this.glow = new ParticlePool(capacity, true);
    this.smoke = new ParticlePool(Math.round(capacity * 0.6), false);
    scene.add(this.smoke.mesh, this.glow.mesh);
  }

  emitGlow(spawn: ParticleSpawn): void {
    this.glow.spawn(spawn);
  }

  emitSmoke(spawn: ParticleSpawn): void {
    this.smoke.spawn(spawn);
  }

  update(dt: number): void {
    this.glow.update(dt);
    this.smoke.update(dt);
  }
}
