import { Color, DoubleSide, InstancedMesh, MeshBasicMaterial, Object3D, PlaneGeometry } from 'three';

const COLORS = ['#ffd23e', '#ff4f6d', '#48d3ff', '#6bf0a4', '#ffffff', '#c78bff'];
const SPREAD_X = 15;
const SPREAD_Z = 8;
const TOP = 9;
const BOTTOM = -0.5;

interface Piece {
  readonly x: number;
  readonly z: number;
  readonly phase: number;
  readonly speed: number;
  readonly spin: number;
}

/** 循環飄落的彩帶：位置由時間直接算出，不需逐片記錄狀態。 */
export class Confetti {
  readonly mesh: InstancedMesh;
  private readonly pieces: readonly Piece[];
  private readonly dummy = new Object3D();

  constructor(count: number) {
    this.mesh = new InstancedMesh(new PlaneGeometry(0.13, 0.2), new MeshBasicMaterial({ side: DoubleSide }), count);
    this.mesh.frustumCulled = false;
    this.pieces = Array.from({ length: count }, (_, i) => {
      this.mesh.setColorAt(i, new Color(COLORS[i % COLORS.length]));
      return {
        x: (Math.random() - 0.5) * SPREAD_X, z: (Math.random() - 0.5) * SPREAD_Z, phase: Math.random(),
        speed: 0.12 + Math.random() * 0.1, spin: 2 + Math.random() * 4,
      };
    });
  }

  update(time: number): void {
    const { dummy } = this;
    this.pieces.forEach(({ x, z, phase, speed, spin }, i) => {
      const fall = (phase + time * speed) % 1;
      dummy.position.set(x + Math.sin(time * 1.4 + phase * 20) * 0.4, TOP + (BOTTOM - TOP) * fall, z);
      dummy.rotation.set(time * spin, phase * 6, time * spin * 0.6);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
