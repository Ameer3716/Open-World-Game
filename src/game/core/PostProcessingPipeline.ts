import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GAME_CONFIG, QUALITY_PRESETS, type QualityLevel } from '../config/config';

export class PostProcessingPipeline {
  private webglComposer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private webgpuPipeline: { render: () => void; dispose?: () => void } | null = null;
  private usePostProcessing = false;

  public async initialize(params: {
    webglRenderer: THREE.WebGLRenderer | null;
    rawRenderer: unknown;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    width: number;
    height: number;
    isSoftwareGl: boolean;
    backend: 'webgpu' | 'webgl2';
    quality: QualityLevel;
  }): Promise<void> {
    const { webglRenderer, rawRenderer, scene, camera, width, height, isSoftwareGl, backend, quality } = params;

    if (isSoftwareGl) {
      this.usePostProcessing = false;
      return;
    }

    if (backend === 'webgl2' && webglRenderer) {
      this.webglComposer = new EffectComposer(webglRenderer);
      const renderPass = new RenderPass(scene, camera);
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
        GAME_CONFIG.rendering.bloomStrength,
        GAME_CONFIG.rendering.bloomRadius,
        GAME_CONFIG.rendering.bloomThreshold,
      );
      const outputPass = new OutputPass();
      this.webglComposer.addPass(renderPass);
      this.webglComposer.addPass(this.bloomPass);
      this.webglComposer.addPass(outputPass);
      this.applyQuality(quality, isSoftwareGl);
      return;
    }

    if (backend === 'webgpu') {
      try {
        const webgpuMod = await import('three/webgpu');
        const tslMod = await import('three/tsl');
        const bloomMod = await import('three/addons/tsl/display/BloomNode.js');

        const RenderPipelineCtor = (
          webgpuMod as unknown as {
            RenderPipeline: new (r: unknown) => { outputNode: unknown; render: () => void; dispose?: () => void };
          }
        ).RenderPipeline;

        if (RenderPipelineCtor && tslMod.pass && bloomMod.bloom) {
          const pipeline = new RenderPipelineCtor(rawRenderer);
          const scenePass = tslMod.pass(scene, camera);
          const colorNode = scenePass.getTextureNode('output');
          const bloomNode = bloomMod.bloom(colorNode);
          bloomNode.threshold.value = GAME_CONFIG.rendering.bloomThreshold;
          bloomNode.strength.value = GAME_CONFIG.rendering.bloomStrength;
          bloomNode.radius.value = GAME_CONFIG.rendering.bloomRadius;
          pipeline.outputNode = colorNode.add(bloomNode);
          this.webgpuPipeline = pipeline;
          this.applyQuality(quality, isSoftwareGl);
        }
      } catch (err) {
        console.warn('[PostProcessingPipeline] WebGPU RenderPipeline unavailable, rendering direct pass:', err);
        this.webgpuPipeline = null;
        this.usePostProcessing = false;
      }
    }
  }

  public applyQuality(quality: QualityLevel, isSoftwareGl: boolean): void {
    const preset = QUALITY_PRESETS[quality];
    this.usePostProcessing = !isSoftwareGl && preset.bloom && Boolean(this.webglComposer || this.webgpuPipeline);
    if (this.bloomPass) {
      this.bloomPass.enabled = this.usePostProcessing;
    }
  }

  public resize(width: number, height: number, pixelRatio: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    if (this.webglComposer) {
      this.webglComposer.setPixelRatio(pixelRatio);
      this.webglComposer.setSize(safeW, safeH);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(safeW, safeH);
    }
  }

  public isActive(): boolean {
    return this.usePostProcessing;
  }

  public render(): boolean {
    if (!this.usePostProcessing) return false;
    if (this.webglComposer) {
      this.webglComposer.render();
      return true;
    }
    if (this.webgpuPipeline) {
      this.webgpuPipeline.render();
      return true;
    }
    return false;
  }

  public dispose(): void {
    this.webglComposer?.dispose();
    this.webglComposer = null;
    this.bloomPass?.dispose();
    this.bloomPass = null;
    this.webgpuPipeline?.dispose?.();
    this.webgpuPipeline = null;
  }
}
