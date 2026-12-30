import { BloomEffect, EffectComposer, EffectPass, HueSaturationEffect, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { HalfFloatType, PCFShadowMap, PerspectiveCamera, SRGBColorSpace, WebGLRenderer, type Scene } from 'three';
import { AdaptiveResolution } from './AdaptiveResolution';
import { SpeedEffect } from './fx/SpeedEffect';
import { installShaderPatches } from './shading';
import { QUALITY, type QualityId, type QualityPreset } from './quality';

installShaderPatches();

/** 單一像素的無效值會被泛光擴散成整片色塊，因此在取樣時排除。 */
const createBloom = (intensity: number): BloomEffect => {
  const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.0, luminanceSmoothing: 0.25, intensity, radius: 0.72 });
  const material = bloom.luminanceMaterial;
  const sample = 'vec4 texel=texture2D(inputBuffer,vUv);';
  if (!material.fragmentShader.includes(sample)) throw new Error('postprocessing 的亮度著色器已變更，需要更新 Stage.ts');
  material.fragmentShader = material.fragmentShader.replace(sample, `${sample}
    if (any(isnan(texel)) || any(isinf(texel))) texel = vec4(0.0);
    texel = clamp(texel, 0.0, 24.0);`);
  return bloom;
};

/** 渲染器、後製管線與解析度管理。整個遊戲只建立一個，場景可替換。 */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly camera = new PerspectiveCamera(62, 1, 0.3, 2400);
  readonly speed = new SpeedEffect();
  private composer: EffectComposer | null = null;
  private scene: Scene | null = null;
  private bloomStrength = 0.6;
  private readonly resolution = new AdaptiveResolution();
  private qualityId: QualityId;

  constructor(private readonly canvas: HTMLCanvasElement, quality: QualityId) {
    this.qualityId = quality;
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false;
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  get quality(): QualityPreset {
    return QUALITY[this.qualityId];
  }

  setQuality(id: QualityId): void {
    this.qualityId = id;
    this.resolution.reset();
    this.rebuild();
    this.resize();
  }

  setScene(scene: Scene, exposure: number, bloom: number): void {
    this.scene = scene;
    this.renderer.toneMappingExposure = exposure;
    this.bloomStrength = bloom;
    this.rebuild();
    this.resize();
  }

  render(dt: number): void {
    if (!this.composer) return;
    this.renderer.info.reset();
    this.composer.render(dt);
    if (this.resolution.update(dt)) this.resize();
  }

  resize(): void {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.quality.maxPixelRatio) * this.resolution.scale);
    this.renderer.setSize(width, height, false);
    this.composer?.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  private rebuild(): void {
    if (!this.scene) return;
    this.composer?.dispose();
    const { quality } = this;
    this.composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType, multisampling: quality.msaa });
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (quality.radialBlur) this.composer.addPass(new EffectPass(this.camera, this.speed));
    this.composer.addPass(new EffectPass(
      this.camera,
      createBloom(this.bloomStrength),
      new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
      new HueSaturationEffect({ saturation: 0.1 }),
      new VignetteEffect({ offset: 0.25, darkness: 0.34 }),
    ));
  }
}
