import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  GAME_CONFIG,
  QUALITY_PRESETS,
  TIME_OF_DAY_PRESETS,
  WEATHER_PRESETS,
  type QualityLevel,
  type TimeOfDayPreset,
  type WeatherPreset,
} from '../config/config';
import type { AssetManager } from '../assets/AssetManager';

export class LightingRig {
  private scene: THREE.Scene;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private skyDome: THREE.Mesh;
  private skyCanvas: HTMLCanvasElement;
  private skyTexture: THREE.CanvasTexture;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private envTexture: THREE.Texture | null = null;

  private activeTimeOfDay: TimeOfDayPreset = GAME_CONFIG.rendering.defaultTimeOfDay;
  private activeWeather: WeatherPreset = GAME_CONFIG.rendering.defaultWeather;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    const tod = TIME_OF_DAY_PRESETS[this.activeTimeOfDay];

    this.sunLight = new THREE.DirectionalLight(tod.sunColor, tod.sunIntensity);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.bias = GAME_CONFIG.lighting.shadowBias;
    this.sunLight.shadow.normalBias = GAME_CONFIG.lighting.shadowNormalBias;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 175;
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(tod.hemiSkyColor, tod.hemiGroundColor, tod.hemiIntensity);
    this.hemiLight.position.set(0, 40, 0);
    this.scene.add(this.hemiLight);

    this.scene.background = new THREE.Color(tod.fogColor);
    this.scene.fog = new THREE.FogExp2(tod.fogColor, tod.fogDensity);

    this.skyCanvas = document.createElement('canvas');
    this.skyCanvas.width = 1024;
    this.skyCanvas.height = 512;
    this.skyTexture = new THREE.CanvasTexture(this.skyCanvas);
    this.skyTexture.colorSpace = THREE.SRGBColorSpace;
    this.skyTexture.mapping = THREE.EquirectangularReflectionMapping;
    this.paintSkyCanvas();
    this.scene.environment = this.skyTexture;

    const skyGeo = new THREE.SphereGeometry(340, 32, 20);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this.skyTexture,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyDome);

    this.applyAtmosphere();
  }

  private paintSkyCanvas(): void {
    const tod = TIME_OF_DAY_PRESETS[this.activeTimeOfDay];
    const isRain = this.activeWeather === 'rain';
    const w = this.skyCanvas.width;
    const h = this.skyCanvas.height;
    const ctx = this.skyCanvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (isRain && !tod.isNight) {
      grad.addColorStop(0.0, '#364454');
      grad.addColorStop(0.32, '#536475');
      grad.addColorStop(0.5, '#768592');
      grad.addColorStop(0.58, '#8a959f');
      grad.addColorStop(1.0, '#5a636b');
    } else {
      grad.addColorStop(0.0, tod.skyTopColor);
      grad.addColorStop(0.28, tod.skyMidColor);
      grad.addColorStop(0.49, tod.skyHorizonColor);
      grad.addColorStop(0.56, tod.isNight ? '#172136' : tod.skyHorizonColor);
      grad.addColorStop(1.0, tod.isNight ? '#0a0f1d' : '#738594');
    }

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle stars at night
    if (tod.isNight && !isRain) {
      ctx.fillStyle = 'rgba(226, 236, 255, 0.72)';
      for (let i = 0; i < 140; i++) {
        const sx = ((i * 7919) % w);
        const sy = ((i * 3571) % Math.floor(h * 0.44));
        const r = (i % 3 === 0) ? 1.4 : 0.85;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Sun / Moon atmospheric disc & halo
    const sunX = (tod.sunAzimuthDeg / 360) * w;
    const sunY = h * (0.5 - (tod.sunElevationDeg / 180));
    const glowRadius = isRain ? 140 : 190;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, glowRadius);
    sunGlow.addColorStop(0, isRain ? 'rgba(220, 228, 238, 0.35)' : tod.skyGlowColor);
    sunGlow.addColorStop(0.25, tod.isNight ? 'rgba(130, 165, 225, 0.22)' : 'rgba(255, 204, 142, 0.35)');
    sunGlow.addColorStop(1, 'rgba(255, 200, 140, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, w, h);

    // Soft coastal cloud wisps
    const cloudAlpha = isRain ? 0.24 : tod.isNight ? 0.08 : 0.16;
    const cloudTint = tod.isNight ? '120, 142, 180' : isRain ? '195, 204, 214' : '255, 244, 232';
    for (let i = 0; i < 24; i++) {
      const cx = ((i * 197 + 80) % (w - 160)) + 80;
      const cy = h * 0.16 + ((i * 73) % Math.floor(h * 0.26));
      const rx = 55 + (i % 5) * 28;
      const ry = 10 + (i % 3) * 6;
      const cGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
      cGrad.addColorStop(0, `rgba(${cloudTint}, ${cloudAlpha})`);
      cGrad.addColorStop(1, `rgba(${cloudTint}, 0)`);
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    this.skyTexture.needsUpdate = true;
  }

  private applyAtmosphere(): void {
    const tod = TIME_OF_DAY_PRESETS[this.activeTimeOfDay];
    const weather = WEATHER_PRESETS[this.activeWeather];

    this.sunLight.color.setHex(tod.sunColor);
    this.sunLight.intensity = tod.sunIntensity * weather.sunDimming;

    this.hemiLight.color.setHex(tod.hemiSkyColor);
    this.hemiLight.groundColor.setHex(tod.hemiGroundColor);
    this.hemiLight.intensity = tod.hemiIntensity * (weather.id === 'rain' ? 0.86 : 1.0);

    const fogColor = new THREE.Color(tod.fogColor);
    if (weather.id === 'rain' && !tod.isNight) {
      fogColor.lerp(new THREE.Color(0x7c8a96), 0.52);
    }
    this.scene.background = fogColor;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(fogColor);
      this.scene.fog.density = tod.fogDensity * weather.fogMultiplier;
    }
  }

  public setAtmosphere(timeOfDay: TimeOfDayPreset, weather: WeatherPreset): void {
    if (this.activeTimeOfDay === timeOfDay && this.activeWeather === weather) return;
    this.activeTimeOfDay = timeOfDay;
    this.activeWeather = weather;
    this.paintSkyCanvas();
    this.applyAtmosphere();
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
      const nightScale = TIME_OF_DAY_PRESETS[this.activeTimeOfDay].isNight ? 0.38 : 1.0;
      (this.scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity =
        preset.envMapIntensity * nightScale;
    }
  }

  public updateFollowTarget(targetPos: THREE.Vector3): void {
    this.skyDome.position.copy(targetPos);
    const tod = TIME_OF_DAY_PRESETS[this.activeTimeOfDay];
    const elev = THREE.MathUtils.degToRad(tod.sunElevationDeg);
    const azim = THREE.MathUtils.degToRad(tod.sunAzimuthDeg);
    const sunDist = 72;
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
