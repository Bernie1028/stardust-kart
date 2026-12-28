import { Mesh, PlaneGeometry, ShaderMaterial } from 'three';

const geometry = new PlaneGeometry(2.7, 3.5).rotateX(-Math.PI / 2);
const OPACITY = 0.62;

/** 車底的接觸陰影，補足陰影貼圖解析度不足的部分，讓車輛穩穩貼在路面上。 */
export class ContactShadow {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor() {
    const material = new ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { uOpacity: { value: OPACITY } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uOpacity; varying vec2 vUv;
        void main() {
          vec2 p = max(abs(vUv - 0.5) * 2.0 - vec2(0.42, 0.5), 0.0) / vec2(0.58, 0.5);
          float shade = 1.0 - smoothstep(0.0, 1.0, length(p));
          gl_FragColor = vec4(0.01, 0.012, 0.03, shade * shade * uOpacity);
        }`,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.position.y = 0.05;
    this.mesh.renderOrder = 3;
  }

  /** contact 為 1 時完全貼地，騰空時淡出。 */
  update(contact: number, pitch: number, roll: number, scale: number): void {
    this.mesh.visible = contact > 0.02;
    this.mesh.material.uniforms.uOpacity.value = OPACITY * contact;
    this.mesh.rotation.set(-pitch, 0, -roll);
    this.mesh.scale.setScalar(scale);
  }
}
