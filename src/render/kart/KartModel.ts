import { Color, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, type Material } from 'three';
import type { CharacterDef } from '../../data/types';
import { buildChassis, type ChassisGeometry } from './chassis';
import { addFade, shadeKart, type KartSurface, type KartUniforms } from '../shading';
import { applyGrain, GRAIN } from '../surface';
import { buildDriver, HEAD_HEIGHT, SCARF_ANCHOR } from './driver';

const GLOW = 2.4;
/** 沒有指定賽道時（選角、頒獎、圖示）使用的輪廓光。 */
const DEFAULT_RIM = new Color('#dfe8ff').multiplyScalar(0.9);

/** 深色視為橡膠（霧面），中亮的灰色視為金屬（光亮），兩者共用同一個材質。 */
const RUBBER_OR_METAL = `
  float partLight = max(vColor.r, max(vColor.g, vColor.b));
  float partGrey = 1.0 - smoothstep(0.4, 0.6, (partLight - min(vColor.r, min(vColor.g, vColor.b))) / max(partLight, 0.001));
  float isMetal = partGrey * smoothstep(0.1, 0.22, partLight);
  roughnessFactor = mix(mix(roughnessFactor, 0.9, 1.0 - smoothstep(0.03, 0.09, partLight)), 0.3, isMetal);
  grainTilt *= 1.0 - isMetal;`;

type Skin = 'fur' | 'hide' | 'shell';

/** 每種角色頭部的表面：毛茸茸、皮膚或機殼。 */
const SKIN: Readonly<Record<CharacterDef['ears'], Skin>> = {
  rabbit: 'fur', fox: 'fur', bear: 'fur', cat: 'fur', crest: 'fur', frog: 'hide', horn: 'hide', antenna: 'shell',
};
const SKIN_ROUGHNESS: Readonly<Record<Skin, number>> = { fur: 0.9, hide: 0.55, shell: 0.4 };

const surfaceOf = (key: 'paint' | 'cloth' | 'rubber' | Skin, roughness = ''): KartSurface => ({ key, roughness, detail: (shader) => applyGrain(shader, GRAIN[key]) });

/** 一輛車的可動模型。結構：root > body（傾斜）> 車體 / 車手 / 車輪。 */
export class KartModel {
  readonly root = new Group();
  readonly body = new Group();
  readonly driver = new Group();
  readonly head: Mesh;
  readonly scarf: Mesh;
  readonly wheels: { readonly pivot: Group; readonly mesh: Mesh; readonly front: boolean; readonly radius: number }[] = [];
  readonly exhausts: ChassisGeometry['exhausts'];
  private readonly uniforms: KartUniforms = { rim: { value: DEFAULT_RIM.clone() }, fade: { value: 1 } };
  private readonly paint: MeshPhysicalMaterial;
  private readonly matte: MeshStandardMaterial;
  private readonly skin: MeshStandardMaterial;
  private readonly hardware: MeshStandardMaterial;
  private readonly glow: MeshBasicMaterial;

  constructor(readonly character: CharacterDef) {
    const chassis = buildChassis(character);
    const driver = buildDriver(character);
    this.exhausts = chassis.exhausts;
    this.paint = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.4 });
    this.matte = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
    this.skin = new MeshStandardMaterial({ vertexColors: true, roughness: SKIN_ROUGHNESS[SKIN[character.ears]], metalness: 0 });
    this.hardware = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.08 });
    shadeKart(this.paint, this.uniforms, 0.35, surfaceOf('paint'));
    shadeKart(this.matte, this.uniforms, 0.75, surfaceOf('cloth'));
    shadeKart(this.skin, this.uniforms, 0.75, surfaceOf(SKIN[character.ears]));
    shadeKart(this.hardware, this.uniforms, 0.45, surfaceOf('rubber', RUBBER_OR_METAL));
    this.glow = new MeshBasicMaterial({ vertexColors: true, color: new Color(GLOW, GLOW, GLOW) });
    this.glow.onBeforeCompile = (shader) => addFade(shader, this.uniforms.fade);
    this.glow.customProgramCacheKey = () => 'kart-glow';

    for (const material of [this.paint, this.matte, this.skin, this.hardware, this.glow]) material.alphaToCoverage = true;

    const solid = (geometry: Mesh['geometry'], material: Material): Mesh => {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };
    this.head = solid(driver.head, this.skin);
    this.head.position.set(0, HEAD_HEIGHT, -0.18);
    // 眼睛與鏡片很小，不需要投影
    this.head.add(new Mesh(driver.headGloss, this.paint));
    this.scarf = solid(driver.scarf, this.matte);
    this.scarf.position.set(...SCARF_ANCHOR);
    this.driver.add(solid(driver.body, this.matte), this.head, this.scarf);
    this.body.add(solid(chassis.paint, this.paint), solid(chassis.matte, this.hardware), new Mesh(chassis.glow, this.glow), this.driver);
    for (const mount of chassis.wheels) {
      const pivot = new Group();
      pivot.position.set(mount.x, mount.radius, mount.z);
      const mesh = solid(chassis.wheel, this.hardware);
      mesh.scale.setScalar(mount.radius);
      pivot.add(mesh);
      this.wheels.push({ pivot, mesh, front: mount.front, radius: mount.radius });
      this.root.add(pivot);
    }
    this.root.add(this.body);
  }

  set rim(color: Color) {
    this.uniforms.rim.value.copy(color);
  }

  /** 1 為完整顯示。 */
  set opacity(value: number) {
    this.uniforms.fade.value = value;
  }

  /** 稜鏡爆發等狀態的整車發光。 */
  setAura(color: Color, intensity: number): void {
    for (const material of [this.paint, this.matte, this.skin, this.hardware]) {
      material.emissive.copy(color);
      material.emissiveIntensity = intensity;
    }
  }

  /** 幽靈車使用的半透明外觀。 */
  makeGhost(): void {
    for (const material of [this.paint, this.matte, this.skin, this.hardware, this.glow]) {
      material.alphaToCoverage = false;
      material.transparent = true;
      material.opacity = 0.32;
      material.depthWrite = false;
    }
    this.root.traverse((node) => {
      node.castShadow = false;
    });
  }
}
