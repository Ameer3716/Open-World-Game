import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { GAME_CONFIG } from '../config/config';
import { ASSET_MANIFEST, type AssetManifestEntry } from './AssetManifest';
import {
  createAsphaltTextureSet,
  createBrickTextureSet,
  createCitySignageTexture,
  createConcreteSidewalkSet,
  createCorrugatedMetalSet,
  createCurtainGlassSet,
  createFoliageClusterTexture,
  createGrassTextureSet,
  createPalmBarkNormalTexture,
  createRadialContactShadowTexture,
  createStuccoBumpTexture,
  type ProceduralPbrSet,
} from './ProceduralTextures';

export type PbrTextureKind = 'asphalt' | 'concrete' | 'grass' | 'brick' | 'curtain_glass' | 'metal';

export interface AssetStatusRecord {
  id: string;
  path: string;
  status: 'loaded' | 'fallback';
  reason?: string;
}

export interface LoadedModelResult {
  group: THREE.Group;
  animations: THREE.AnimationClip[];
  isFallback: boolean;
}

export class AssetManager {
  private gltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader;
  private ktx2Loader: KTX2Loader;
  private textureLoader: THREE.TextureLoader;
  private rgbeLoader: HDRLoader;
  private loadingManager: THREE.LoadingManager;

  private modelCache = new Map<string, GLTF>();
  private missingPaths = new Set<string>();
  private textureCache = new Map<string, THREE.Texture>();
  private proceduralSets = new Map<string, ProceduralPbrSet>();
  private mixers = new Set<THREE.AnimationMixer>();
  private statusRecords = new Map<string, AssetStatusRecord>();
  private maxAnisotropy = 4;

  constructor(maxAnisotropy = 4) {
    this.maxAnisotropy = maxAnisotropy;
    this.loadingManager = new THREE.LoadingManager();

    this.dracoLoader = new DRACOLoader(this.loadingManager);
    this.dracoLoader.setDecoderPath(GAME_CONFIG.rendering.dracoDecoderPath);

    this.ktx2Loader = new KTX2Loader(this.loadingManager);
    this.ktx2Loader.setTranscoderPath(GAME_CONFIG.rendering.ktx2TranscoderPath);

    this.gltfLoader = new GLTFLoader(this.loadingManager);
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    this.textureLoader = new THREE.TextureLoader(this.loadingManager);
    this.rgbeLoader = new HDRLoader(this.loadingManager);
  }

  public configureKtx2Support(renderer: THREE.WebGLRenderer | null): void {
    try {
      if (renderer) {
        this.ktx2Loader.detectSupport(renderer);
        return;
      }
      // WebGPU backend has no WebGLRenderer; probe a throwaway WebGL2 context
      // for compressed-texture support and configure the transcoder directly.
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2');
      if (!gl) return;
      const has = (name: string) => Boolean(gl.getExtension(name));
      const astcExt = gl.getExtension('WEBGL_compressed_texture_astc') as
        | { getSupportedProfiles?: () => string[] }
        | null;
      (this.ktx2Loader as unknown as { workerConfig: Record<string, boolean> }).workerConfig = {
        astcSupported: has('WEBGL_compressed_texture_astc'),
        astcHDRSupported: Boolean(
          astcExt?.getSupportedProfiles?.().includes('hdr'),
        ),
        etc1Supported: has('WEBGL_compressed_texture_etc1'),
        etc2Supported: has('WEBGL_compressed_texture_etc'),
        dxtSupported: has('WEBGL_compressed_texture_s3tc'),
        bptcSupported: has('EXT_texture_compression_bptc'),
        pvrtcSupported:
          has('WEBGL_compressed_texture_pvrtc') ||
          has('WEBKIT_WEBGL_compressed_texture_pvrtc'),
      };
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // KTX2 detection may fail on restricted contexts; fallback textures handle this safely.
    }
  }

  public setMaxAnisotropy(anisotropy: number): void {
    this.maxAnisotropy = Math.max(1, anisotropy);
    for (const tex of this.textureCache.values()) {
      tex.anisotropy = this.maxAnisotropy;
      tex.needsUpdate = true;
    }
  }

  public createMixer(root: THREE.Object3D): THREE.AnimationMixer {
    const mixer = new THREE.AnimationMixer(root);
    this.mixers.add(mixer);
    return mixer;
  }

  public updateMixers(dtSec: number): void {
    for (const mixer of this.mixers) {
      mixer.update(dtSec);
    }
  }

  public getStatusRecords(): AssetStatusRecord[] {
    return Array.from(this.statusRecords.values());
  }

  public getFallbackCount(): number {
    let count = 0;
    for (const rec of this.statusRecords.values()) {
      if (rec.status === 'fallback') count++;
    }
    return count;
  }

  public async loadModel(
    id: string,
    fallbackBuilder: () => THREE.Group,
  ): Promise<LoadedModelResult> {
    const entry: AssetManifestEntry | undefined = ASSET_MANIFEST[id];
    if (!entry) {
      console.warn(`[AssetManager] Unknown asset manifest id "${id}". Using procedural fallback.`);
      this.statusRecords.set(id, { id, path: '(unregistered)', status: 'fallback', reason: 'Not in manifest' });
      return { group: fallbackBuilder(), animations: [], isFallback: true };
    }

    const cached = this.modelCache.get(entry.path);
    if (cached) {
      return {
        group: skeletonClone(cached.scene) as THREE.Group,
        animations: cached.animations,
        isFallback: false,
      };
    }

    if (this.missingPaths.has(entry.path)) {
      return { group: fallbackBuilder(), animations: [], isFallback: true };
    }

    try {
      const response = await fetch(entry.path, {
        method: 'HEAD',
        signal: AbortSignal.timeout(350),
      });
      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || contentType.includes('text/html')) {
        throw new Error(`Asset unavailable (${response.status})`);
      }

      const gltf = await new Promise<GLTF>((resolve, reject) => {
        this.gltfLoader.load(entry.path, resolve, undefined, reject);
      });

      this.modelCache.set(entry.path, gltf);
      this.statusRecords.set(id, { id, path: entry.path, status: 'loaded' });
      return {
        group: skeletonClone(gltf.scene) as THREE.Group,
        animations: gltf.animations,
        isFallback: false,
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Missing asset file';
      this.missingPaths.add(entry.path);
      console.warn(`[AssetManager] Missing optional model "${entry.path}" (${reason}). Using procedural fallback.`);
      this.statusRecords.set(id, {
        id,
        path: entry.path,
        status: 'fallback',
        reason,
      });
      return {
        group: fallbackBuilder(),
        animations: [],
        isFallback: true,
      };
    }
  }

  private createProceduralSetByKind(kind: PbrTextureKind): ProceduralPbrSet {
    switch (kind) {
      case 'asphalt':
        return createAsphaltTextureSet(512, this.maxAnisotropy);
      case 'concrete':
        return createConcreteSidewalkSet(512, this.maxAnisotropy);
      case 'grass':
        return createGrassTextureSet(512, this.maxAnisotropy);
      case 'brick':
        return createBrickTextureSet(512, this.maxAnisotropy);
      case 'curtain_glass':
        return createCurtainGlassSet(512, this.maxAnisotropy);
      case 'metal':
        return createCorrugatedMetalSet(256, this.maxAnisotropy);
    }
  }

  public async loadPbrTextureSet(
    id: string,
    kind: PbrTextureKind,
    repeatX: number,
    repeatY: number,
  ): Promise<ProceduralPbrSet> {
    const cacheKey = `${id}:${repeatX}:${repeatY}`;
    const existing = this.proceduralSets.get(cacheKey);
    if (existing) {
      return existing;
    }

    const entry = ASSET_MANIFEST[id];
    const pbrSet = this.createProceduralSetByKind(kind);

    pbrSet.map.repeat.set(repeatX, repeatY);
    pbrSet.normalMap.repeat.set(repeatX, repeatY);
    pbrSet.roughnessMap.repeat.set(repeatX, repeatY);
    pbrSet.aoMap.repeat.set(repeatX, repeatY);
    pbrSet.bumpMap.repeat.set(repeatX, repeatY);

    if (entry && !this.missingPaths.has(entry.path)) {
      try {
        const res = await fetch(entry.path, {
          method: 'HEAD',
          signal: AbortSignal.timeout(350),
        });
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || contentType.includes('text/html')) {
          throw new Error(`Texture unavailable (${res.status})`);
        }
        const loadedTex = await new Promise<THREE.Texture>((resolve, reject) => {
          if (entry.compressed === 'ktx2') {
            this.ktx2Loader.load(entry.path, resolve, undefined, reject);
          } else {
            this.textureLoader.load(entry.path, resolve, undefined, reject);
          }
        });
        loadedTex.colorSpace = THREE.SRGBColorSpace;
        loadedTex.wrapS = THREE.RepeatWrapping;
        loadedTex.wrapT = THREE.RepeatWrapping;
        loadedTex.repeat.set(repeatX, repeatY);
        loadedTex.anisotropy = this.maxAnisotropy;
        pbrSet.map.dispose();
        pbrSet.map = loadedTex as unknown as THREE.CanvasTexture;
        this.statusRecords.set(id, { id, path: entry.path, status: 'loaded' });
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Missing texture file';
        this.missingPaths.add(entry.path);
        console.warn(`[AssetManager] Missing optional texture "${entry.path}" (${reason}). Using procedural PBR set.`);
        this.statusRecords.set(id, {
          id,
          path: entry.path,
          status: 'fallback',
          reason,
        });
      }
    }

    this.textureCache.set(`${cacheKey}:map`, pbrSet.map);
    this.textureCache.set(`${cacheKey}:normal`, pbrSet.normalMap);
    this.textureCache.set(`${cacheKey}:rough`, pbrSet.roughnessMap);
    this.textureCache.set(`${cacheKey}:ao`, pbrSet.aoMap);
    this.textureCache.set(`${cacheKey}:bump`, pbrSet.bumpMap);
    this.proceduralSets.set(cacheKey, pbrSet);
    return pbrSet;
  }

  public async loadHdriEnvironment(id: string): Promise<THREE.Texture | null> {
    const entry = ASSET_MANIFEST[id];
    if (!entry || this.missingPaths.has(entry.path)) return null;

    try {
      const res = await fetch(entry.path, {
        method: 'HEAD',
        signal: AbortSignal.timeout(350),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || contentType.includes('text/html')) {
        throw new Error(`HDRI unavailable (${res.status})`);
      }
      const tex = await new Promise<THREE.DataTexture>((resolve, reject) => {
        this.rgbeLoader.load(entry.path, resolve, undefined, reject);
      });
      tex.mapping = THREE.EquirectangularReflectionMapping;
      this.textureCache.set(id, tex);
      this.statusRecords.set(id, { id, path: entry.path, status: 'loaded' });
      return tex;
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Missing HDRI file';
      this.missingPaths.add(entry.path);
      console.warn(`[AssetManager] Missing optional HDRI "${entry.path}" (${reason}). Using RoomEnvironment IBL.`);
      this.statusRecords.set(id, {
        id,
        path: entry.path,
        status: 'fallback',
        reason,
      });
      return null;
    }
  }

  public getContactShadowTexture(): THREE.CanvasTexture {
    const key = 'procedural:contact_shadow';
    const existing = this.textureCache.get(key);
    if (existing) return existing as THREE.CanvasTexture;
    const tex = createRadialContactShadowTexture(128);
    this.textureCache.set(key, tex);
    return tex;
  }

  public getStuccoBumpTexture(): THREE.CanvasTexture {
    const key = 'procedural:stucco_bump';
    const existing = this.textureCache.get(key);
    if (existing) return existing as THREE.CanvasTexture;
    const tex = createStuccoBumpTexture(256);
    tex.repeat.set(3, 3);
    this.textureCache.set(key, tex);
    return tex;
  }

  public getFoliageClusterTexture(): THREE.CanvasTexture {
    const key = 'procedural:foliage_cluster';
    const existing = this.textureCache.get(key);
    if (existing) return existing as THREE.CanvasTexture;
    const tex = createFoliageClusterTexture(256);
    this.textureCache.set(key, tex);
    return tex;
  }

  public getCitySignageTexture(): THREE.CanvasTexture {
    const key = 'procedural:city_signage';
    const existing = this.textureCache.get(key);
    if (existing) return existing as THREE.CanvasTexture;
    const tex = createCitySignageTexture();
    this.textureCache.set(key, tex);
    return tex;
  }

  public getPalmBarkNormalTexture(): THREE.CanvasTexture {
    const key = 'procedural:palm_bark_normal';
    const existing = this.textureCache.get(key);
    if (existing) return existing as THREE.CanvasTexture;
    const tex = createPalmBarkNormalTexture(256);
    tex.repeat.set(1, 5);
    this.textureCache.set(key, tex);
    return tex;
  }

  public dispose(): void {
    for (const mixer of this.mixers) {
      mixer.stopAllAction();
    }
    this.mixers.clear();

    for (const tex of this.textureCache.values()) {
      tex.dispose();
    }
    this.textureCache.clear();
    this.proceduralSets.clear();
    this.missingPaths.clear();

    for (const gltf of this.modelCache.values()) {
      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });
    }
    this.modelCache.clear();
    this.dracoLoader.dispose();
    this.ktx2Loader.dispose();
  }
}
