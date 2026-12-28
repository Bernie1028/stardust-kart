import { Color, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, type Material } from 'three';
import type { CharacterDef } from '../../data/types';
import { buildChassis, type ChassisGeometry } from './chassis';
import { addRimLight } from '../shading';
import { buildDriver, HEAD_HEIGHT, SCARF_ANCHOR } from './driver';

const GLOW = 2.4;

/** 一輛車的可動模型。結構：root > body（傾斜）> 車體 / 車手 / 車輪。 */
export class KartModel {
  readonly root = new Group();
  readonly body = new Group();
  readonly driver = new Group();
  readonly head: Mesh;
  readonly scarf: Mesh;
  readonly wheels: { readonly pivot: Group; readonly mesh: Mesh; readonly front: boolean; readonly radius: number }[] = [];
  readonly exhausts: ChassisGeometry['exhausts'];
  private readonly paint: MeshPhysicalMaterial;
  private readonly matte: MeshStandardMaterial;
  private readonly glow: MeshBasicMaterial;

  constructor(readonly character: CharacterDef) {
    const chassis = buildChassis(character);
    const driver = buildDriver(character);
    this.exhausts = chassis.exhausts;
    this.paint = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.4 });
    this.matte = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.08 });
    addRimLight(this.paint, 0.35);
    addRimLight(this.matte, 0.75);
    this.glow = new MeshBasicMaterial({ vertexColors: true, color: new Color(GLOW, GLOW, GLOW) });

    const solid = (geometry: Mesh['geometry'], material: Material): Mesh => {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };
    this.head = solid(driver.head, this.matte);
    this.head.position.set(0, HEAD_HEIGHT, -0.18);
    // 眼睛與鏡片很小，不需要投影
    this.head.add(new Mesh(driver.headGloss, this.paint));
    this.scarf = solid(driver.scarf, this.matte);
    this.scarf.position.set(...SCARF_ANCHOR);
    this.driver.add(solid(driver.body, this.matte), this.head, this.scarf);
    this.body.add(solid(chassis.paint, this.paint), solid(chassis.matte, this.matte), new Mesh(chassis.glow, this.glow), this.driver);
    for (const mount of chassis.wheels) {
      const pivot = new Group();
      pivot.position.set(mount.x, mount.radius, mount.z);
      const mesh = solid(chassis.wheel, this.matte);
      mesh.scale.setScalar(mount.radius);
      pivot.add(mesh);
      this.wheels.push({ pivot, mesh, front: mount.front, radius: mount.radius });
      this.root.add(pivot);
    }
    this.root.add(this.body);
  }

  /** 稜鏡爆發等狀態的整車發光。 */
  setAura(color: Color, intensity: number): void {
    for (const material of [this.paint, this.matte]) {
      material.emissive.copy(color);
      material.emissiveIntensity = intensity;
    }
  }

  /** 幽靈車使用的半透明外觀。 */
  makeGhost(): void {
    for (const material of [this.paint, this.matte, this.glow]) {
      material.transparent = true;
      material.opacity = 0.32;
      material.depthWrite = false;
    }
    this.root.traverse((node) => {
      node.castShadow = false;
    });
  }
}
