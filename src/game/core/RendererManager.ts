import * as THREE from 'three';
import { GAME_CONFIG, QUALITY_PRESETS, type QualityLevel, type RenderBackendType } from '../config/config';
import { getClampedPixelRatio } from './foundationMath';
import { PostProcessingPipeline } from './PostProcessingPipeline';

export interface RendererCapabilitiesInfo {
  backend: RenderBackendType;
  isSoftwareGl: boolean;
  gpuVendor: string;
  maxAnisotropy: number;
  webgpuSupported: boolean;
}

export interface RendererFrameStats {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

type AnyThreeRenderer = THREE.WebGLRenderer | {
  domElement: HTMLCanvasElement;
  outputColorSpace: string;
  toneMapping: THREE.ToneMapping;
  toneMappingExposure: number;
  shadowMap: { enabled: boolean; type?: THREE.ShadowMapType };
  info: {
    render: { calls: number; triangles: number };
    memory: { geometries: number; textures: number };
  };
  setSize: (width: number, height: number, updateStyle?: boolean) => void;
  setPixelRatio: (ratio: number) => void;
  render: (scene: THREE.Scene, camera: THREE.Camera) => void;
  dispose: () => void;
};

export function detectSoftwareWebGL(): { isSoftwareGl: boolean; gpuRenderer: string } {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) {
      return { isSoftwareGl: true, gpuRenderer: 'No WebGL context' };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpuRenderer = String(gl.getParameter(param) ?? 'Unknown GPU');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuRenderer);
    return { isSoftwareGl, gpuRenderer };
  } catch {
    return { isSoftwareGl: true, gpuRenderer: 'Probe failed' };
  }
}

export class RendererManager {
  private container: HTMLElement;
  private renderer!: AnyThreeRenderer;
  private webglRenderer: THREE.WebGLRenderer | null = null;
  private postProcessing = new PostProcessingPipeline();
  private capabilitiesInfo: RendererCapabilitiesInfo = {
    backend: 'webgl2',
    isSoftwareGl: false,
    gpuVendor: 'Unknown',
    maxAnisotropy: 4,
    webgpuSupported: false,
  };
  private currentQuality: QualityLevel = GAME_CONFIG.rendering.defaultQuality;
  private currentResolutionScale = 1.0;
  private contextLostHandler: ((e: Event) => void) | null = null;
  private contextRestoredHandler: (() => void) | null = null;
  private onContextStateChange?: (lost: boolean) => void;

  constructor(container: HTMLElement, onContextStateChange?: (lost: boolean) => void) {
    this.container = container;
    this.onContextStateChange = onContextStateChange;
  }

  public async initialize(quality: QualityLevel): Promise<RendererCapabilitiesInfo> {
    this.currentQuality = quality;
    const { isSoftwareGl, gpuRenderer } = detectSoftwareWebGL();
    const preset = QUALITY_PRESETS[quality];

    let webgpuAdapterAvailable = false;
    const navGpu = (navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown | null> } }).gpu;

    if (GAME_CONFIG.rendering.preferWebGPU && !isSoftwareGl && navGpu) {
      try {
        const adapter = await navGpu.requestAdapter();
        webgpuAdapterAvailable = Boolean(adapter);
      } catch {
        webgpuAdapterAvailable = false;
      }
    }

    if (webgpuAdapterAvailable) {
      try {
        const webgpuMod = await import('three/webgpu');
        const WebGPURendererCtor = webgpuMod.WebGPURenderer;
        const gpuRendererInstance = new WebGPURendererCtor({
          antialias: quality !== 'low',
          powerPreference: 'high-performance',
        });
        await gpuRendererInstance.init();

        gpuRendererInstance.outputColorSpace = THREE.SRGBColorSpace;
        gpuRendererInstance.toneMapping = THREE.ACESFilmicToneMapping;
        gpuRendererInstance.toneMappingExposure = GAME_CONFIG.rendering.toneMappingExposure;
        gpuRendererInstance.shadowMap.enabled = preset.shadowsEnabled;

        this.renderer = gpuRendererInstance as unknown as AnyThreeRenderer;
        this.capabilitiesInfo = {
          backend: 'webgpu',
          isSoftwareGl: false,
          gpuVendor: gpuRenderer,
          maxAnisotropy: preset.textureMaxAnisotropy,
          webgpuSupported: true,
        };

        this.mountCanvas(this.renderer.domElement);
        this.resize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
        return this.capabilitiesInfo;
      } catch (err) {
        console.warn('[RendererManager] WebGPU initialization failed, falling back to WebGL 2:', err);
      }
    }

    // Compatibility Fallback: WebGL 2
    const glRenderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl && quality !== 'low',
      powerPreference: 'high-performance',
      preserveDrawingBuffer: isSoftwareGl,
    });

    glRenderer.outputColorSpace = THREE.SRGBColorSpace;
    glRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    glRenderer.toneMappingExposure = GAME_CONFIG.rendering.toneMappingExposure;
    glRenderer.shadowMap.enabled = !isSoftwareGl && preset.shadowsEnabled;
    glRenderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.webglRenderer = glRenderer;
    this.renderer = glRenderer;

    const maxAniso = Math.min(
      glRenderer.capabilities.getMaxAnisotropy() || 1,
      preset.textureMaxAnisotropy,
    );

    this.capabilitiesInfo = {
      backend: 'webgl2',
      isSoftwareGl,
      gpuVendor: gpuRenderer,
      maxAnisotropy: maxAniso,
      webgpuSupported: webgpuAdapterAvailable,
    };

    this.attachContextListeners(glRenderer.domElement);
    this.mountCanvas(glRenderer.domElement);
    this.resize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    return this.capabilitiesInfo;
  }

  private mountCanvas(canvas: HTMLCanvasElement): void {
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.dataset.testid = 'game-canvas';
    this.container.innerHTML = '';
    this.container.appendChild(canvas);
  }

  private attachContextListeners(canvas: HTMLCanvasElement): void {
    this.contextLostHandler = (e: Event) => {
      e.preventDefault();
      console.warn('[RendererManager] WebGL context lost.');
      this.onContextStateChange?.(true);
    };
    this.contextRestoredHandler = () => {
      console.info('[RendererManager] WebGL context restored.');
      this.onContextStateChange?.(false);
    };
    canvas.addEventListener('webglcontextlost', this.contextLostHandler);
    canvas.addEventListener('webglcontextrestored', this.contextRestoredHandler);
  }

  public async initializePostProcessing(scene: THREE.Scene, camera: THREE.PerspectiveCamera): Promise<void> {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    await this.postProcessing.initialize({
      webglRenderer: this.webglRenderer,
      rawRenderer: this.renderer,
      scene,
      camera,
      width: w,
      height: h,
      isSoftwareGl: this.capabilitiesInfo.isSoftwareGl,
      backend: this.capabilitiesInfo.backend,
      quality: this.currentQuality,
    });
  }

  public getCapabilities(): RendererCapabilitiesInfo {
    return this.capabilitiesInfo;
  }

  public getWebGLRenderer(): THREE.WebGLRenderer | null {
    return this.webglRenderer;
  }

  public getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public applyQuality(quality: QualityLevel, resolutionScale = this.currentResolutionScale): void {
    this.currentQuality = quality;
    this.currentResolutionScale = resolutionScale;
    const preset = QUALITY_PRESETS[quality];

    this.renderer.shadowMap.enabled = !this.capabilitiesInfo.isSoftwareGl && preset.shadowsEnabled;

    const pixelRatio = this.capabilitiesInfo.isSoftwareGl
      ? 1
      : getClampedPixelRatio(window.devicePixelRatio, quality, resolutionScale);
    this.renderer.setPixelRatio(pixelRatio);
    this.postProcessing.applyQuality(quality, this.capabilitiesInfo.isSoftwareGl);
    this.postProcessing.resize(
      this.container.clientWidth || window.innerWidth,
      this.container.clientHeight || window.innerHeight,
      pixelRatio,
    );
  }

  public setResolutionScale(scale: number): void {
    this.applyQuality(this.currentQuality, scale);
  }

  public resize(width: number, height: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const pixelRatio = this.capabilitiesInfo.isSoftwareGl
      ? 1
      : getClampedPixelRatio(window.devicePixelRatio, this.currentQuality, this.currentResolutionScale);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(safeW, safeH, false);
    this.postProcessing.resize(safeW, safeH, pixelRatio);
  }

  public precompile(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.capabilitiesInfo.isSoftwareGl) return;
    if (this.webglRenderer) {
      this.webglRenderer.compile(scene, camera);
    }
  }

  public render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (!this.postProcessing.render()) {
      this.renderer.render(scene, camera);
    }
  }

  public getStats(): RendererFrameStats {
    const info = this.renderer.info;
    return {
      drawCalls: info?.render?.calls ?? 0,
      triangles: info?.render?.triangles ?? 0,
      geometries: info?.memory?.geometries ?? 0,
      textures: info?.memory?.textures ?? 0,
    };
  }

  public dispose(): void {
    const canvas = this.renderer?.domElement;
    if (canvas && this.contextLostHandler && this.contextRestoredHandler) {
      canvas.removeEventListener('webglcontextlost', this.contextLostHandler);
      canvas.removeEventListener('webglcontextrestored', this.contextRestoredHandler);
    }
    this.postProcessing.dispose();
    this.renderer?.dispose();
    if (canvas && canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
