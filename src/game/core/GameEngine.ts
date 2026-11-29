import * as THREE from 'three';
import {
  GAME_CONFIG,
  TIME_OF_DAY_PRESETS,
  type GameLifecycleState,
  type QualityLevel,
  type TimeOfDayPreset,
  type WeatherPreset,
} from '../config/config';
import { AssetManager } from '../assets/AssetManager';
import { RendererManager } from './RendererManager';
import { PerformanceMonitor } from './PerformanceMonitor';
import { GameLoop } from './GameLoop';
import { LightingRig } from './LightingRig';
import { CityWorld } from '../world/CityWorld';
import { WeatherSystem } from '../world/WeatherSystem';
import { clampCameraOutsideColliders, getDistrictDisplayName } from '../world/cityLayoutMath';
import { BaselineCharacter } from '../player/BaselineCharacter';
import { VehicleManager } from '../vehicles/VehicleManager';
import { UIBridge } from '../ui-bridge/UIBridge';

const _desiredCamPos = new THREE.Vector3();
const _desiredLookAt = new THREE.Vector3();

export class GameEngine {
  private container: HTMLElement;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private rendererManager: RendererManager;
  private assetManager: AssetManager;
  private lightingRig: LightingRig;
  private world: CityWorld;
  private weatherSystem: WeatherSystem;
  private player: BaselineCharacter;
  private vehicleManager: VehicleManager;
  private perfMonitor: PerformanceMonitor;
  private gameLoop: GameLoop | null = null;
  public readonly uiBridge: UIBridge;

  private gameState: GameLifecycleState = 'title';
  private quality: QualityLevel = GAME_CONFIG.rendering.defaultQuality;
  private timeOfDay: TimeOfDayPreset = GAME_CONFIG.rendering.defaultTimeOfDay;
  private weather: WeatherPreset = GAME_CONFIG.rendering.defaultWeather;
  private disposed = false;

  // Input & camera orbit state
  private keysPressed = new Set<string>();
  private jumpQueued = false;
  private interactQueued = false;
  private cameraYaw = Math.PI;
  private cameraPitch = 0.24;
  private isDraggingCamera = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private tourAngle = 0.55;
  private smoothLookAt = new THREE.Vector3();
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, autostart = false) {
    this.container = container;
    this.gameState = autostart ? 'playing' : 'title';
    document.body.dataset.state = this.gameState;
    document.body.dataset.driving = 'false';

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(
      GAME_CONFIG.camera.fov,
      w / Math.max(1, h),
      GAME_CONFIG.camera.near,
      GAME_CONFIG.camera.far,
    );

    this.uiBridge = new UIBridge(this.quality);
    this.perfMonitor = new PerformanceMonitor();
    this.assetManager = new AssetManager(4);
    this.lightingRig = new LightingRig(this.scene);
    this.world = new CityWorld();
    this.weatherSystem = new WeatherSystem();
    this.player = new BaselineCharacter();
    this.vehicleManager = new VehicleManager();

    this.rendererManager = new RendererManager(this.container, (lost) => {
      this.uiBridge.update({ contextLost: lost }, true);
    });
  }

  public async initialize(): Promise<void> {
    const caps = await this.rendererManager.initialize(this.quality);
    if (this.disposed) return;

    this.assetManager.setMaxAnisotropy(caps.maxAnisotropy);
    const webgl = this.rendererManager.getWebGLRenderer();
    if (webgl) {
      this.assetManager.configureKtx2Support(webgl);
    }

    await Promise.all([
      this.world.build(this.assetManager, caps.isSoftwareGl),
      this.player.initialize(this.assetManager),
    ]);
    if (this.disposed) return;

    await this.vehicleManager.initialize(this.assetManager, this.world, caps.isSoftwareGl);
    if (this.disposed) return;

    this.lightingRig.applyQuality(this.quality, caps.isSoftwareGl);
    this.world.applyQuality(this.quality, caps.isSoftwareGl);
    this.vehicleManager.applyQuality(this.quality, caps.isSoftwareGl);
    this.applyAtmosphereToSystems(caps.isSoftwareGl);

    await this.rendererManager.initializePostProcessing(this.scene, this.camera);
    if (this.disposed) return;

    const streamAnchorX = this.gameState === 'title' ? 200 : this.player.root.position.x;
    const streamAnchorZ = this.gameState === 'title' ? 0 : this.player.root.position.z;
    this.world.updateStreaming(streamAnchorX, streamAnchorZ, this.quality, true);
    this.player.root.position.y = this.world.getFloorHeightAt(
      this.player.root.position.x,
      this.player.root.position.z,
    );
    this.scene.add(this.world.root);
    this.scene.add(this.weatherSystem.root);
    this.scene.add(this.player.root);
    this.scene.add(this.vehicleManager.root);

    this.smoothLookAt.copy(this.player.root.position).add(new THREE.Vector3(0, GAME_CONFIG.camera.followLookHeight, 0));
    this.snapCameraToState();

    this.rendererManager.precompile(this.scene, this.camera);
    this.lightingRig.updateFollowTarget(this.player.root.position);
    this.rendererManager.render(this.scene, this.camera);

    this.attachListeners();

    // Populate RoomEnvironment / HDRI reflections without delaying first paint
    void this.lightingRig.setupEnvironment(webgl, this.assetManager).then(() => {
      if (!this.disposed) {
        this.lightingRig.applyQuality(this.quality, caps.isSoftwareGl);
        this.uiBridge.update(
          {
            assetRecords: this.assetManager.getStatusRecords(),
            fallbackAssetCount: this.assetManager.getFallbackCount(),
          },
          true,
        );
      }
    });

    const initialDistrict = this.world.getDistrictAt(this.player.root.position.x, this.player.root.position.z);
    this.uiBridge.update(
      {
        gameState: this.gameState,
        backend: caps.backend,
        isSoftwareGl: caps.isSoftwareGl,
        gpuVendor: caps.gpuVendor,
        timeOfDay: this.timeOfDay,
        weather: this.weather,
        district: initialDistrict,
        districtName: getDistrictDisplayName(initialDistrict),
        activeChunks: this.world.getActiveChunkCount(),
        playerX: Math.round(this.player.root.position.x),
        playerZ: Math.round(this.player.root.position.z),
        cameraYaw: this.cameraYaw,
        assetRecords: this.assetManager.getStatusRecords(),
        fallbackAssetCount: this.assetManager.getFallbackCount(),
      },
      true,
    );

    this.gameLoop = new GameLoop(caps.isSoftwareGl, {
      onFixedUpdate: (fixedDt) => this.stepSimulation(fixedDt),
      onRender: (frameDt, rawDt) => this.renderFrame(frameDt, rawDt),
      onVisibilityPauseChange: (hidden) => {
        this.keysPressed.clear();
        this.isDraggingCamera = false;
        this.uiBridge.update({ pausedByVisibility: hidden }, true);
      },
      getWebGLContext: () => {
        const glRenderer = this.rendererManager.getWebGLRenderer();
        return glRenderer ? (glRenderer.getContext() as WebGL2RenderingContext) : null;
      },
    });
    this.gameLoop.start();
  }

  private snapCameraToState(): void {
    const p = this.player.root.position;
    if (this.gameState === 'title') {
      this.camera.position.set(
        290 + Math.sin(this.tourAngle) * 10,
        22 + Math.sin(this.tourAngle * 0.7) * 2.5,
        -60 + Math.cos(this.tourAngle) * 8,
      );
      this.smoothLookAt.set(90, 14, 24);
      this.camera.lookAt(this.smoothLookAt);
    } else {
      const isDriving = Boolean(this.vehicleManager.getActiveVehicle());
      const dist = isDriving ? GAME_CONFIG.vehicles.cameraFollowDistance : GAME_CONFIG.camera.followDistance;
      const followH = isDriving ? GAME_CONFIG.vehicles.cameraFollowHeight : GAME_CONFIG.camera.followHeight;
      const lookH = isDriving ? GAME_CONFIG.vehicles.cameraLookHeight : GAME_CONFIG.camera.followLookHeight;
      const anchorY = p.y + lookH;
      const rawX = p.x - Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * dist;
      const rawY = p.y + followH + Math.sin(this.cameraPitch) * dist;
      const rawZ = p.z - Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * dist;
      const colliders = this.world.getNearbyColliders(p.x, p.z);
      const safe = clampCameraOutsideColliders(p.x, anchorY, p.z, rawX, rawY, rawZ, colliders);
      this.camera.position.set(safe.x, safe.y, safe.z);
      this.smoothLookAt.set(p.x, anchorY, p.z);
      this.camera.lookAt(this.smoothLookAt);
    }
  }

  public toggleEnterExitVehicle(): void {
    if (this.gameState !== 'playing') return;
    const active = this.vehicleManager.getActiveVehicle();
    if (active) {
      const exitPos = this.vehicleManager.exitActiveVehicle(this.world);
      if (exitPos) {
        this.player.root.position.set(
          exitPos.x,
          this.world.getFloorHeightAt(exitPos.x, exitPos.z),
          exitPos.z,
        );
      }
      this.player.root.visible = true;
      document.body.dataset.driving = 'false';
      this.emitImmediateSnapshot();
    } else {
      const p = this.player.root.position;
      const nearest = this.vehicleManager.getNearestEnterable(p.x, p.z);
      if (nearest) {
        this.vehicleManager.enterVehicle(nearest.id);
        this.player.root.visible = false;
        this.cameraYaw = nearest.kinematics.yaw;
        document.body.dataset.driving = 'true';
        this.emitImmediateSnapshot();
      }
    }
  }

  private emitImmediateSnapshot(): void {
    const p = this.player.root.position;
    const active = this.vehicleManager.getActiveVehicle();
    const nearby = active ? null : this.vehicleManager.getNearestEnterable(p.x, p.z);
    const district = this.world.getDistrictAt(p.x, p.z);
    this.uiBridge.update(
      {
        isDriving: Boolean(active),
        activeVehicleName: active ? active.displayName : null,
        nearbyVehicleName: nearby ? nearby.displayName : null,
        vehicleSpeedKmh: active ? Math.round(Math.abs(active.kinematics.speed) * 3.6) : 0,
        vehicleMarkers: this.vehicleManager.getVehicleRadarMarkers(),
        district,
        districtName: getDistrictDisplayName(district),
        activeChunks: this.world.getActiveChunkCount(),
        playerX: Math.round(p.x),
        playerZ: Math.round(p.z),
        cameraYaw: this.cameraYaw,
      },
      true,
    );
  }

  private stepSimulation(fixedDt: number): void {
    if (this.gameState === 'paused') return;

    this.assetManager.updateMixers(fixedDt);
    const p = this.player.root.position;
    const floorY = this.world.getFloorHeightAt(p.x, p.z);

    if (this.gameState === 'title') {
      this.tourAngle += GAME_CONFIG.camera.titleTourSpeed * fixedDt;
      this.player.updateFixed(
        fixedDt,
        {
          forward: 0,
          strafe: 0,
          sprint: false,
          jumpPressed: false,
          cameraYaw: this.cameraYaw,
        },
        [],
        floorY,
      );
      this.vehicleManager.updateFixed(
        fixedDt,
        { throttle: 0, steer: 0, handbrake: false },
        200,
        0,
        p.x,
        p.z,
        false,
        this.world,
      );
      return;
    }

    if (this.interactQueued) {
      this.interactQueued = false;
      this.toggleEnterExitVehicle();
    }

    const forward =
      (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp') ? 1 : 0) -
      (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown') ? 1 : 0);
    const strafe =
      (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft') ? 1 : 0) -
      (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight') ? 1 : 0);

    if (this.keysPressed.has('KeyQ')) this.cameraYaw += 1.8 * fixedDt;
    if (this.keysPressed.has('KeyE')) this.cameraYaw -= 1.8 * fixedDt;

    const jumpPressed = this.jumpQueued;
    this.jumpQueued = false;

    const activeVehicle = this.vehicleManager.getActiveVehicle();

    if (activeVehicle) {
      this.vehicleManager.updateFixed(
        fixedDt,
        {
          throttle: forward,
          steer: strafe,
          handbrake: this.keysPressed.has('Space'),
        },
        activeVehicle.kinematics.x,
        activeVehicle.kinematics.z,
        activeVehicle.kinematics.x,
        activeVehicle.kinematics.z,
        false,
        this.world,
      );

      const vx = activeVehicle.kinematics.x;
      const vz = activeVehicle.kinematics.z;
      this.player.root.position.set(vx, this.world.getFloorHeightAt(vx, vz), vz);

      // Gentle chase camera auto-alignment behind car while moving
      if (!this.isDraggingCamera && !this.keysPressed.has('KeyQ') && !this.keysPressed.has('KeyE')) {
        if (Math.abs(activeVehicle.kinematics.speed) > 1.8) {
          let yawDiff = activeVehicle.kinematics.yaw - this.cameraYaw;
          while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
          while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
          this.cameraYaw += yawDiff * (1 - Math.exp(-3.4 * fixedDt));
        }
      }

      this.world.updateStreaming(vx, vz, this.quality);
    } else {
      const colliders = this.world.getNearbyColliders(p.x, p.z);
      this.player.updateFixed(
        fixedDt,
        {
          forward,
          strafe,
          sprint: this.keysPressed.has('ShiftLeft') || this.keysPressed.has('ShiftRight'),
          jumpPressed,
          cameraYaw: this.cameraYaw,
        },
        colliders,
        this.world.getFloorHeightAt(p.x, p.z),
      );
      this.vehicleManager.updateFixed(
        fixedDt,
        { throttle: 0, steer: 0, handbrake: false },
        this.player.root.position.x,
        this.player.root.position.z,
        this.player.root.position.x,
        this.player.root.position.z,
        true,
        this.world,
      );
      this.world.updateStreaming(this.player.root.position.x, this.player.root.position.z, this.quality);
    }
  }

  private renderFrame(frameDt: number, rawDt: number): void {
    const p = this.player.root.position;
    const dampAlpha = 1 - Math.exp(-GAME_CONFIG.camera.dampingLambda * frameDt);

    if (this.gameState === 'title') {
      _desiredCamPos.set(
        290 + Math.sin(this.tourAngle) * 10,
        22 + Math.sin(this.tourAngle * 0.7) * 2.5,
        -60 + Math.cos(this.tourAngle) * 8,
      );
      _desiredLookAt.set(90, 14, 24);
      this.camera.position.lerp(_desiredCamPos, Math.max(0.05, dampAlpha * 0.5));
      this.smoothLookAt.lerp(_desiredLookAt, Math.max(0.05, dampAlpha * 0.5));
      this.camera.lookAt(this.smoothLookAt);
    } else if (this.gameState === 'playing') {
      const activeVehicle = this.vehicleManager.getActiveVehicle();
      const dist = activeVehicle ? GAME_CONFIG.vehicles.cameraFollowDistance : GAME_CONFIG.camera.followDistance;
      const followH = activeVehicle ? GAME_CONFIG.vehicles.cameraFollowHeight : GAME_CONFIG.camera.followHeight;
      const lookH = activeVehicle ? GAME_CONFIG.vehicles.cameraLookHeight : GAME_CONFIG.camera.followLookHeight;
      const anchorY = p.y + lookH;
      const rawX = p.x - Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * dist;
      const rawY = p.y + followH + Math.sin(this.cameraPitch) * dist;
      const rawZ = p.z - Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * dist;
      const colliders = this.world.getNearbyColliders(p.x, p.z);
      const safe = clampCameraOutsideColliders(p.x, anchorY, p.z, rawX, rawY, rawZ, colliders);

      _desiredCamPos.set(safe.x, safe.y, safe.z);
      _desiredLookAt.set(p.x, anchorY, p.z);
      this.camera.position.lerp(_desiredCamPos, dampAlpha);
      this.smoothLookAt.lerp(_desiredLookAt, dampAlpha);
      this.camera.lookAt(this.smoothLookAt);
    }

    const rainX = this.gameState === 'title' ? this.camera.position.x : p.x;
    const rainZ = this.gameState === 'title' ? this.camera.position.z : p.z;
    this.weatherSystem.update(frameDt, rainX, rainZ);
    this.lightingRig.updateFollowTarget(p);
    this.rendererManager.render(this.scene, this.camera);

    const caps = this.rendererManager.getCapabilities();
    const { metrics, scaleChanged } = this.perfMonitor.recordFrame(rawDt, this.quality, caps.isSoftwareGl);
    if (scaleChanged) {
      this.rendererManager.setResolutionScale(metrics.resolutionScale);
    }

    const stats = this.rendererManager.getStats();
    const district = this.world.getDistrictAt(p.x, p.z);
    const active = this.vehicleManager.getActiveVehicle();
    const nearby = active ? null : this.vehicleManager.getNearestEnterable(p.x, p.z);

    this.uiBridge.update({
      fps: metrics.fps,
      frameTimeMs: metrics.frameTimeMs,
      resolutionScale: metrics.resolutionScale,
      memoryMb: metrics.memoryMb,
      drawCalls: stats.drawCalls,
      triangles: stats.triangles,
      playerSpeed: Math.round(this.player.getHorizontalSpeed() * 10) / 10,
      isDriving: Boolean(active),
      activeVehicleName: active ? active.displayName : null,
      nearbyVehicleName: nearby ? nearby.displayName : null,
      vehicleSpeedKmh: active ? Math.round(Math.abs(active.kinematics.speed) * 3.6) : 0,
      vehicleMarkers: this.vehicleManager.getVehicleRadarMarkers(),
      district,
      districtName: getDistrictDisplayName(district),
      activeChunks: this.world.getActiveChunkCount(),
      playerX: Math.round(p.x),
      playerZ: Math.round(p.z),
      cameraYaw: this.cameraYaw,
    });
  }

  public setGameState(nextState: GameLifecycleState): void {
    if (this.gameState === nextState) return;
    this.gameState = nextState;
    document.body.dataset.state = nextState;
    this.keysPressed.clear();
    this.isDraggingCamera = false;
    this.jumpQueued = false;

    if (nextState === 'playing') {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      this.world.updateStreaming(this.player.root.position.x, this.player.root.position.z, this.quality, true);
      this.snapCameraToState();
    } else if (nextState === 'title') {
      this.world.updateStreaming(200, 0, this.quality, true);
      this.snapCameraToState();
    }

    this.uiBridge.update({ gameState: nextState }, true);
  }

  private applyAtmosphereToSystems(isSoftwareGl: boolean): void {
    const todCfg = TIME_OF_DAY_PRESETS[this.timeOfDay];
    const isRain = this.weather === 'rain';
    this.lightingRig.setAtmosphere(this.timeOfDay, this.weather);
    this.lightingRig.applyQuality(this.quality, isSoftwareGl);
    this.world.setWeatherState(isRain, isSoftwareGl);
    this.world.setTimeOfDayState(todCfg.emissiveMultiplier);
    this.vehicleManager.setLightingState(todCfg.isNight, isRain);
    this.weatherSystem.setRainEnabled(isRain);
  }

  public setTimeOfDay(nextTime: TimeOfDayPreset): void {
    this.timeOfDay = nextTime;
    const caps = this.rendererManager.getCapabilities();
    this.applyAtmosphereToSystems(caps.isSoftwareGl);
    this.uiBridge.update({ timeOfDay: nextTime }, true);
  }

  public setWeather(nextWeather: WeatherPreset): void {
    this.weather = nextWeather;
    const caps = this.rendererManager.getCapabilities();
    this.applyAtmosphereToSystems(caps.isSoftwareGl);
    this.uiBridge.update({ weather: nextWeather }, true);
  }

  public setQuality(nextQuality: QualityLevel): void {
    this.quality = nextQuality;
    const caps = this.rendererManager.getCapabilities();
    const resetScale = this.perfMonitor.resetScaleForQuality(nextQuality);
    this.rendererManager.applyQuality(nextQuality, resetScale);
    this.lightingRig.applyQuality(nextQuality, caps.isSoftwareGl);
    this.world.applyQuality(nextQuality, caps.isSoftwareGl);
    this.vehicleManager.applyQuality(nextQuality, caps.isSoftwareGl);
    const activeChunks = this.world.updateStreaming(
      this.player.root.position.x,
      this.player.root.position.z,
      nextQuality,
      true,
    );

    this.uiBridge.update(
      {
        quality: nextQuality,
        resolutionScale: resetScale,
        activeChunks,
      },
      true,
    );
  }

  public setAdaptiveResolution(enabled: boolean): void {
    const nextScale = this.perfMonitor.setAdaptiveEnabled(enabled, this.quality);
    this.rendererManager.setResolutionScale(nextScale);
    this.uiBridge.update(
      {
        adaptiveResolution: enabled,
        resolutionScale: nextScale,
      },
      true,
    );
  }

  public resetCameraAndPlayer(): void {
    this.vehicleManager.resetVehicles(this.world);
    this.player.root.visible = true;
    document.body.dataset.driving = 'false';
    this.player.resetToSpawn();
    this.world.updateStreaming(this.player.root.position.x, this.player.root.position.z, this.quality, true);
    this.player.root.position.y = this.world.getFloorHeightAt(
      this.player.root.position.x,
      this.player.root.position.z,
    );
    this.cameraYaw = Math.PI;
    this.cameraPitch = 0.24;
    this.snapCameraToState();
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.gameState === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.setGameState('playing');
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.gameState === 'playing') {
        this.setGameState('paused');
        return;
      }
      if (this.gameState === 'paused') {
        this.setGameState('playing');
        return;
      }
    }

    if (this.gameState !== 'playing') return;

    if (e.code === 'Space' && !this.keysPressed.has('Space')) {
      this.jumpQueued = true;
    }
    if (e.code === 'KeyF' && !this.keysPressed.has('KeyF')) {
      this.interactQueued = true;
    }
    this.keysPressed.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysPressed.delete(e.code);
  };

  private onWindowBlur = (): void => {
    this.keysPressed.clear();
    this.isDraggingCamera = false;
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.gameState !== 'playing') return;
    if (e.target !== this.rendererManager.getDomElement()) return;
    this.isDraggingCamera = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDraggingCamera || this.gameState !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.cameraYaw -= dx * 0.0055;
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + dy * 0.004, -0.15, 0.78);
  };

  private onPointerUp = (): void => {
    this.isDraggingCamera = false;
  };

  private attachListeners(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);

    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, entry.contentRect.width);
        const h = Math.max(1, entry.contentRect.height);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.rendererManager.resize(w, h);
      }
    });
    this.resizeObserver.observe(this.container);
  }

  public dispose(): void {
    this.disposed = true;
    this.gameLoop?.stop();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.resizeObserver?.disconnect();
    this.vehicleManager.dispose();
    this.player.dispose();
    this.weatherSystem.dispose();
    this.world.dispose();
    this.lightingRig.dispose();
    this.assetManager.dispose();
    this.rendererManager.dispose();
  }
}
