import {
  GAME_CONFIG,
  type DistrictId,
  type GameLifecycleState,
  type QualityLevel,
  type RenderBackendType,
  type TimeOfDayPreset,
  type WeatherPreset,
} from '../config/config';
import { shouldEmitUISnapshot } from '../core/foundationMath';
import type { AssetStatusRecord } from '../assets/AssetManager';
import type { VehicleRadarMarker } from '../vehicles/VehicleManager';

export interface GameSnapshot {
  gameState: GameLifecycleState;
  backend: RenderBackendType;
  isSoftwareGl: boolean;
  gpuVendor: string;
  quality: QualityLevel;
  timeOfDay: TimeOfDayPreset;
  weather: WeatherPreset;
  adaptiveResolution: boolean;
  resolutionScale: number;
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  memoryMb: number | null;
  pausedByVisibility: boolean;
  contextLost: boolean;
  playerSpeed: number;
  isDriving: boolean;
  activeVehicleName: string | null;
  nearbyVehicleName: string | null;
  vehicleSpeedKmh: number;
  vehicleMarkers: VehicleRadarMarker[];
  district: DistrictId;
  districtName: string;
  activeChunks: number;
  playerX: number;
  playerZ: number;
  cameraYaw: number;
  assetRecords: AssetStatusRecord[];
  fallbackAssetCount: number;
}

type SnapshotListener = (snapshot: GameSnapshot) => void;

export class UIBridge {
  private snapshot: GameSnapshot;
  private listeners = new Set<SnapshotListener>();
  private lastEmitMs = 0;

  constructor(initialQuality: QualityLevel) {
    this.snapshot = {
      gameState: 'title',
      backend: 'webgl2',
      isSoftwareGl: false,
      gpuVendor: 'Initializing...',
      quality: initialQuality,
      timeOfDay: GAME_CONFIG.rendering.defaultTimeOfDay,
      weather: GAME_CONFIG.rendering.defaultWeather,
      adaptiveResolution: GAME_CONFIG.performance.adaptiveResolutionDefault,
      resolutionScale: 1.0,
      fps: 60,
      frameTimeMs: 16.7,
      drawCalls: 0,
      triangles: 0,
      memoryMb: null,
      pausedByVisibility: false,
      contextLost: false,
      playerSpeed: 0,
      isDriving: false,
      activeVehicleName: null,
      nearbyVehicleName: null,
      vehicleSpeedKmh: 0,
      vehicleMarkers: [],
      district: 'downtown',
      districtName: 'Downtown Core',
      activeChunks: 0,
      playerX: GAME_CONFIG.player.spawnPosition.x,
      playerZ: GAME_CONFIG.player.spawnPosition.z,
      cameraYaw: GAME_CONFIG.player.spawnYaw,
      assetRecords: [],
      fallbackAssetCount: 0,
    };
  }

  public subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): GameSnapshot {
    return this.snapshot;
  }

  public update(partial: Partial<GameSnapshot>, force = false): void {
    const nowMs = performance.now();
    this.snapshot = { ...this.snapshot, ...partial };
    if (!shouldEmitUISnapshot(this.lastEmitMs, nowMs, force)) {
      return;
    }
    this.lastEmitMs = nowMs;
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }
}
