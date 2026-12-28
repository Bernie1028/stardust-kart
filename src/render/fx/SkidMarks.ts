import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial, type Scene } from 'three';

const CAPACITY = 1400;
const HALF_WIDTH = 0.16;

interface TrailPoint { x: number; y: number; z: number; rx: number; rz: number }

/** 環狀緩衝的胎痕：寫滿後覆蓋最舊的，不會無限成長。 */
export class SkidMarks {
  private readonly position = new Float32Array(CAPACITY * 4 * 3);
  private readonly alpha = new Float32Array(CAPACITY * 4);
  private readonly geometry = new BufferGeometry();
  private readonly trails = new Map<number, TrailPoint>();
  private cursor = 0;
  private dirty = false;

  constructor(scene: Scene) {
    const position = new BufferAttribute(this.position, 3).setUsage(DynamicDrawUsage);
    const alpha = new BufferAttribute(this.alpha, 1).setUsage(DynamicDrawUsage);
    const index = new Uint16Array(CAPACITY * 6);
    for (let i = 0; i < CAPACITY; i++) index.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6);
    this.geometry.setAttribute('position', position);
    this.geometry.setAttribute('aAlpha', alpha);
    this.geometry.setIndex(new BufferAttribute(index, 1));
    const mesh = new Mesh(this.geometry, new ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute float aAlpha; varying float vAlpha; void main() { vAlpha = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float vAlpha; void main() { gl_FragColor = vec4(0.03, 0.03, 0.045, vAlpha); }',
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    scene.add(mesh);
  }

  /** key 為輪胎識別；active 為 false 時結束該條胎痕。 */
  draw(key: number, active: boolean, x: number, y: number, z: number, yaw: number, strength: number): void {
    if (!active) {
      this.trails.delete(key);
      return;
    }
    const point: TrailPoint = { x, y: y + 0.05, z, rx: -Math.cos(yaw) * HALF_WIDTH, rz: Math.sin(yaw) * HALF_WIDTH };
    const last = this.trails.get(key);
    if (last && Math.hypot(last.x - x, last.z - z) < 0.45) return;
    this.trails.set(key, point);
    if (!last) return;
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % CAPACITY;
    this.position.set([
      last.x - last.rx, last.y, last.z - last.rz, last.x + last.rx, last.y, last.z + last.rz,
      point.x + point.rx, point.y, point.z + point.rz, point.x - point.rx, point.y, point.z - point.rz,
    ], i * 12);
    this.alpha.fill(strength, i * 4, i * 4 + 4);
    this.dirty = true;
  }

  update(dt: number): void {
    const fade = Math.exp(-dt * 0.12);
    for (let i = 0; i < this.alpha.length; i++) this.alpha[i] *= fade;
    this.geometry.getAttribute('aAlpha').needsUpdate = true;
    if (!this.dirty) return;
    this.geometry.getAttribute('position').needsUpdate = true;
    this.dirty = false;
  }
}
