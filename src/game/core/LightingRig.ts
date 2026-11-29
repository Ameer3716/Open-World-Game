import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GAME_CONFIG, QUALITY_PRESETS, type QualityLevel } from '../config/config';
import type { AssetManager } from '../assets/AssetManager';

export class LightingRig {
  private scene: THREE.Scene;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private skyDome: THREE.Mesh;
  private skyTexture: THREE.CanvasTexture;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private envTexture: THREE.Texture | null = null;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Warm sunset / late-afternoon coastal sun directional light
    this.sunLight = new THREE.DirectionalLight(
      GAME_CONFIG.lighting.sunColor,
      GAME_CONFIG.lighting.sunIntensity,
    );
    const elev = THREE.MathUtils.degToRad(GAME_CONFIG.lighting.sunElevationDeg);
    const azim = THREE.MathUtils.degToRad(GAME_CONFIG.lighting.sunAzimuthDeg);
    const sunDist = 65;
    this.sunLight.position.set(
      Math.cos(elev) * Math.sin(azim) * sunDist,
      Math.sin(elev) * sunDist,
      Math.cos(elev) * Math.cos(azim) * sunDist,
    );
    this.sunLight.castShadow = true;
    this.sunLight.shadow.bias = GAME_CONFIG.lighting.shadowBias;
    this.sunLight.shadow.normalBias = GAME_CONFIG.lighting.shadowNormalBias;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 160;
    const d = 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.mapSize.set(1024, 1024);

    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Cool sky / warm ground bounce fill
    this.hemiLight = new THREE.HemisphereLight(
      GAME_CONFIG.lighting.hemiSkyColor,
      GAME_CONFIG.lighting.hemiGroundColor,
      GAME_CONFIG.lighting.hemiIntensity,
    );
    this.hemiLight.position.set(0, 40, 0);
    this.scene.add(this.hemiLight);

    // Horizon-matched atmospheric fog
    this.scene.background = new THREE.Color(GAME_CONFIG.lighting.fogColor);
    this.scene.fog = new THREE.FogExp2(
      GAME_CONFIG.lighting.fogColor,
      GAME_CONFIG.lighting.fogDensity,
    );

    // Cross-backend (WebGPU + WebGL2) procedural sunlit coastal sky dome
    this.skyTexture = this.createCoastalSkyTexture();
    const skyGeo = new THREE.SphereGeometry(280, 32, 20);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this.skyTexture,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyDome);
  }

  private createCoastalSkyTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0.0, '#1e4b82');
    grad.addColorStop(0.28, '#4a7eb0');
    grad.addColorStop(0.45, '#9ec1dc');
    grad.addColorStop(0.51, '#e8cbb0');
    grad.addColorStop(0.56, '#c2d5e6');
    grad.addColorStop(1.0, '#7c8f9e');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle warm sun glow near azimuth
    const sunGlow = ctx.createRadialGradient(340, 114, 4, 340, 114, 96);
    sunGlow.addColorStop(0, 'rgba(255, 240, 206, 0.92)');
    sunGlow.addColorStop(0.25, 'rgba(255, 206, 146, 0.42)');
    sunGlow.addColorStop(1, 'rgba(255, 195, 130, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public async setupEnvironment(
    webglRenderer: THREE.WebGLRenderer | null,
    assetManager: AssetManager,
  ): Promise<void> {
    const hdri = await assetManager.loadHdriEnvironment('coastal_sunset_hdri');
    if (hdri && webglRenderer) {
      const pmrem = new THREE.PMREMGenerator(webglRenderer);
      pmrem.compileEquirectangularShader();
      this.envTarget = pmrem.fromEquirectangular(hdri);
      this.envTexture = this.envTarget.texture;
      this.scene.environment = this.envTexture;
      pmrem.dispose();
      return;
    }

    if (hdri) {
      this.envTexture = hdri;
      this.scene.environment = hdri;
      return;
    }

    if (webglRenderer) {
      const pmrem = new THREE.PMREMGenerator(webglRenderer);
      this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.envTexture = this.envTarget.texture;
      this.scene.environment = this.envTexture;
      pmrem.dispose();
    } else {
      // On WebGPU backend without HDRI file, use sky texture as equirectangular IBL reflection fallback
      this.skyTexture.mapping = THREE.EquirectangularReflectionMapping;
      this.scene.environment = this.skyTexture;
    }
  }

  public applyQuality(quality: QualityLevel, isSoftwareGl: boolean): void {
    const preset = QUALITY_PRESETS[quality];
    this.sunLight.castShadow = !isSoftwareGl && preset.shadowsEnabled;

    if (this.sunLight.shadow.mapSize.width !== preset.shadowMapSize) {
      this.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }

    const d = preset.shadowDistance * 0.5;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.updateProjectionMatrix();

    if ('environmentIntensity' in this.scene) {
      (this.scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = preset.envMapIntensity;
    }
  }

  public updateFollowTarget(targetPos: THREE.Vector3): void {
    this.skyDome.position.copy(targetPos);
    const elev = THREE.MathUtils.degToRad(GAME_CONFIG.lighting.sunElevationDeg);
    const azim = THREE.MathUtils.degToRad(GAME_CONFIG.lighting.sunAzimuthDeg);
    const sunDist = 65;
    this.sunLight.target.position.set(targetPos.x, 0, targetPos.z);
    this.sunLight.position.set(
      targetPos.x + Math.cos(elev) * Math.sin(azim) * sunDist,
      Math.sin(elev) * sunDist,
      targetPos.z + Math.cos(elev) * Math.cos(azim) * sunDist,
    );
  }

  public dispose(): void {
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.skyTexture.dispose();
    this.envTarget?.dispose();
  }
}
