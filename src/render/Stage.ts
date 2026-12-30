import { BloomEffect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { HalfFloatType, PCFShadowMap, PerspectiveCamera, SRGBColorSpace, WebGLRenderer, type Scene, type Vector3 } from 'three';
import { AdaptiveResolution } from './AdaptiveResolution';
import { AtmosphereEffect } from './fx/AtmosphereEffect';
import { GradeEffect } from './fx/GradeEffect';
import { SpeedEffect } from './fx/SpeedEffect';
import { NEUTRAL_GRADE, type Look } from './look';
import { coverageSamples, installShaderPatches } from './shading';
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

/** 戶外場景的光影風格；室內展示場景不需要。 */
export interface OutdoorLook {
  readonly look: Look;
  readonly sunDirection: Vector3;
}

/** 渲染器、後製管線與解析度管理。整個遊戲只建立一個，場景可替換。 */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly camera = new PerspectiveCamera(62, 1, 0.3, 2400);
  readonly speed = new SpeedEffect();
  private composer: EffectComposer | null = null;
  private speedPass: EffectPass | null = null;
  private scene: Scene | null = null;
  private bloomStrength = 0.6;
  private outdoor: OutdoorLook | null = null;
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

  setScene(scene: Scene, exposure: number, bloom: number, outdoor: OutdoorLook | null = null): void {
    this.outdoor = outdoor;
    this.scene = scene;
    this.renderer.toneMappingExposure = exposure;
    this.bloomStrength = bloom;
    this.rebuild();
    this.resize();
  }

  render(dt: number): void {
    if (!this.composer) return;
    this.renderer.info.reset();
    if (this.speedPass) this.speedPass.enabled = this.speed.active;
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
    const { quality, outdoor } = this;
    this.composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType, multisampling: quality.msaa });
    // 只有繪製場景需要多重取樣；第一個全螢幕效果寫入單一取樣的緩衝區，省下一次解析（加速時的第二個效果仍會寫回原緩衝區）
    this.composer.outputBuffer.samples = 0;
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (outdoor && quality.airSamples > 0) {
      this.composer.addPass(new EffectPass(this.camera, new AtmosphereEffect(this.camera, outdoor.sunDirection, outdoor.look, quality.airSamples)));
    }
    coverageSamples.value = Math.max(1, quality.msaa);
    this.speed.setBlurSamples(quality.blurSamples);
    this.speedPass = quality.blurSamples > 0 ? new EffectPass(this.camera, this.speed) : null;
    if (this.speedPass) this.composer.addPass(this.speedPass);
    this.composer.addPass(new EffectPass(
      this.camera,
      ...(quality.blurSamples > 0 ? [] : [this.speed]),
      createBloom(this.bloomStrength),
      new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
      new GradeEffect(outdoor?.look.grade ?? NEUTRAL_GRADE),
      new VignetteEffect({ offset: 0.25, darkness: 0.3 }),
    ));
  }
}
