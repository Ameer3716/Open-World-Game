export type QualityLevel = 'low' | 'medium' | 'high';
export type RenderBackendType = 'webgpu' | 'webgl2';
export type GameLifecycleState = 'title' | 'playing' | 'paused';
export type DistrictId = 'downtown' | 'suburbs' | 'docks';
export type VehicleArchetypeId = 'coupe' | 'sedan' | 'suv' | 'police' | 'van';
export type TimeOfDayPreset = 'golden' | 'noon' | 'night';
export type WeatherPreset = 'clear' | 'rain';

export interface TimeOfDayConfig {
  id: TimeOfDayPreset;
  label: string;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  sunColor: number;
  sunIntensity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  fogColor: number;
  fogDensity: number;
  skyTopColor: string;
  skyMidColor: string;
  skyHorizonColor: string;
  skyGlowColor: string;
  emissiveMultiplier: number;
  isNight: boolean;
}

export const TIME_OF_DAY_PRESETS: Record<TimeOfDayPreset, TimeOfDayConfig> = {
  golden: {
    id: 'golden',
    label: 'Golden Hour',
    sunElevationDeg: 26,
    sunAzimuthDeg: 138,
    sunColor: 0xffd39c,
    sunIntensity: 2.65,
    hemiSkyColor: 0x7cb6e8,
    hemiGroundColor: 0x5c4f44,
    hemiIntensity: 0.88,
    fogColor: 0xc8d4e0,
    fogDensity: 0.00195,
    skyTopColor: '#19467c',
    skyMidColor: '#4c82b4',
    skyHorizonColor: '#ecc5a1',
    skyGlowColor: 'rgba(255, 224, 174, 0.92)',
    emissiveMultiplier: 1.0,
    isNight: false,
  },
  noon: {
    id: 'noon',
    label: 'Tropical Noon',
    sunElevationDeg: 58,
    sunAzimuthDeg: 198,
    sunColor: 0xfff5e4,
    sunIntensity: 2.9,
    hemiSkyColor: 0x90ccf8,
    hemiGroundColor: 0x544b41,
    hemiIntensity: 0.88,
    fogColor: 0xbfd9ee,
    fogDensity: 0.0016,
    skyTopColor: '#1a5ca8',
    skyMidColor: '#5ea1da',
    skyHorizonColor: '#cfe5f4',
    skyGlowColor: 'rgba(255, 250, 234, 0.88)',
    emissiveMultiplier: 0.45,
    isNight: false,
  },
  night: {
    id: 'night',
    label: 'Neon Night',
    sunElevationDeg: 18,
    sunAzimuthDeg: 245,
    sunColor: 0x89a9dc,
    sunIntensity: 0.85,
    hemiSkyColor: 0x20355a,
    hemiGroundColor: 0x161820,
    hemiIntensity: 0.52,
    fogColor: 0x0e1726,
    fogDensity: 0.0026,
    skyTopColor: '#050914',
    skyMidColor: '#0c1830',
    skyHorizonColor: '#1f2b46',
    skyGlowColor: 'rgba(182, 206, 255, 0.52)',
    emissiveMultiplier: 2.2,
    isNight: true,
  },
};

export interface WeatherConfig {
  id: WeatherPreset;
  label: string;
  rainIntensity: number;
  asphaltRoughness: number;
  asphaltClearcoat: number;
  fogMultiplier: number;
  sunDimming: number;
}

export const WEATHER_PRESETS: Record<WeatherPreset, WeatherConfig> = {
  clear: {
    id: 'clear',
    label: 'Clear Coast',
    rainIntensity: 0,
    asphaltRoughness: 0.86,
    asphaltClearcoat: 0.0,
    fogMultiplier: 1.0,
    sunDimming: 1.0,
  },
  rain: {
    id: 'rain',
    label: 'Coastal Rain',
    rainIntensity: 1.0,
    asphaltRoughness: 0.16,
    asphaltClearcoat: 0.92,
    fogMultiplier: 1.48,
    sunDimming: 0.62,
  },
};

export interface VehicleArchetypeConfig {
  id: VehicleArchetypeId;
  displayName: string;
  topSpeed: number; // m/s
  reverseSpeed: number; // m/s
  accel: number; // m/s^2
  brake: number; // m/s^2
  turnRate: number; // rad/s
  lateralGrip: number;
  width: number;
  height: number;
  length: number;
  defaultColors: number[];
}

export const VEHICLE_ARCHETYPES: Record<VehicleArchetypeId, VehicleArchetypeConfig> = {
  coupe: {
    id: 'coupe',
    displayName: 'Veloce GT',
    topSpeed: 42,
    reverseSpeed: 12,
    accel: 19.5,
    brake: 28,
    turnRate: 2.55,
    lateralGrip: 9.2,
    width: 1.94,
    height: 1.28,
    length: 4.35,
    defaultColors: [0xb91c1c, 0xeab308, 0x1d4ed8, 0xf8fafc, 0x18181b],
  },
  sedan: {
    id: 'sedan',
    displayName: 'Solis Cruiser',
    topSpeed: 34,
    reverseSpeed: 11,
    accel: 15.0,
    brake: 24,
    turnRate: 2.3,
    lateralGrip: 8.4,
    width: 1.92,
    height: 1.42,
    length: 4.55,
    defaultColors: [0x334155, 0x94a3b8, 0x0f766e, 0x7c2d12, 0xe2e8f0],
  },
  suv: {
    id: 'suv',
    displayName: 'Bayshore XL',
    topSpeed: 31,
    reverseSpeed: 10,
    accel: 13.5,
    brake: 22,
    turnRate: 2.05,
    lateralGrip: 7.6,
    width: 2.08,
    height: 1.74,
    length: 4.85,
    defaultColors: [0x1e293b, 0x3f6212, 0x78350f, 0xd6d3d1, 0x0c4a6e],
  },
  police: {
    id: 'police',
    displayName: 'SCPD Interceptor',
    topSpeed: 40,
    reverseSpeed: 12,
    accel: 18.5,
    brake: 27,
    turnRate: 2.45,
    lateralGrip: 8.8,
    width: 1.96,
    height: 1.46,
    length: 4.65,
    defaultColors: [0x111827],
  },
  van: {
    id: 'van',
    displayName: 'Harbor Cargo',
    topSpeed: 27,
    reverseSpeed: 9,
    accel: 11.0,
    brake: 20,
    turnRate: 1.85,
    lateralGrip: 7.0,
    width: 2.12,
    height: 2.14,
    length: 5.2,
    defaultColors: [0xe5e7eb, 0xd97706, 0x2563eb, 0x475569],
  },
};

export interface QualityPresetConfig {
  label: string;
  maxPixelRatio: number;
  minResolutionScale: number;
  maxResolutionScale: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowDistance: number;
  drawDistance: number;
  chunkStreamRadius: number;
  textureMaxAnisotropy: number;
  textureSize: number;
  ambientOcclusion: boolean;
  bloom: boolean;
  ssr: boolean;
  filmGrain: boolean;
  envMapIntensity: number;
  npcDensity: number;
  trafficDensity: number;
  propDensity: number;
  vehicleLodDistance: number;
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPresetConfig> = {
  low: {
    label: 'Low',
    maxPixelRatio: 1.0,
    minResolutionScale: 0.6,
    maxResolutionScale: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    shadowDistance: 50,
    drawDistance: 240,
    chunkStreamRadius: 2,
    textureMaxAnisotropy: 2,
    textureSize: 512,
    ambientOcclusion: false,
    bloom: false,
    ssr: false,
    filmGrain: false,
    envMapIntensity: 0.85,
    npcDensity: 0.35,
    trafficDensity: 0.35,
    propDensity: 0.4,
    vehicleLodDistance: 36,
  },
  medium: {
    label: 'Medium',
    maxPixelRatio: 1.25,
    minResolutionScale: 0.7,
    maxResolutionScale: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowDistance: 90,
    drawDistance: 360,
    chunkStreamRadius: 3,
    textureMaxAnisotropy: 4,
    textureSize: 1024,
    ambientOcclusion: true,
    bloom: false,
    ssr: false,
    filmGrain: false,
    envMapIntensity: 1.0,
    npcDensity: 0.65,
    trafficDensity: 0.65,
    propDensity: 0.75,
    vehicleLodDistance: 52,
  },
  high: {
    label: 'High',
    maxPixelRatio: 1.5,
    minResolutionScale: 0.75,
    maxResolutionScale: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowDistance: 118,
    drawDistance: 540,
    chunkStreamRadius: 3,
    textureMaxAnisotropy: 8,
    textureSize: 1024,
    ambientOcclusion: true,
    bloom: true,
    ssr: true,
    filmGrain: false,
    envMapIntensity: 1.15,
    npcDensity: 1.0,
    trafficDensity: 1.0,
    propDensity: 1.0,
    vehicleLodDistance: 68,
  },
};

export const GAME_CONFIG = {
  title: 'Solis Coast',
  stage: 2,

  rendering: {
    defaultQuality: 'high' as QualityLevel,
    defaultTimeOfDay: 'golden' as TimeOfDayPreset,
    defaultWeather: 'clear' as WeatherPreset,
    hardPixelRatioCap: 1.5,
    preferWebGPU: true,
    toneMappingExposure: 1.08,
    bloomStrength: 0.24,
    bloomRadius: 0.35,
    bloomThreshold: 0.92,
    dracoDecoderPath: 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/',
    ktx2TranscoderPath: 'https://unpkg.com/three@0.187.0/examples/jsm/libs/basis/',
  },

  simulation: {
    fixedTimestepSec: 1 / 60,
    maxFrameDeltaSec: 0.05,
    maxSubStepsPerFrame: 4,
    uiBridgeMaxHz: 10,
    uiBridgeMinIntervalMs: 100,
    pauseOnTabHidden: true,
  },

  performance: {
    adaptiveResolutionDefault: true,
    fpsSampleWindow: 24,
    downscaleThresholdFps: 36,
    upscaleThresholdFps: 56,
    scaleStepDown: 0.08,
    scaleStepUp: 0.04,
    cooldownSec: 1.5,
    targetTriangleBudgetHigh: 550_000,
    targetTriangleBudgetLow: 220_000,
    targetDrawCallMax: 300,
  },

  camera: {
    fov: 54,
    near: 0.15,
    far: 980,
    followDistance: 5.5,
    followHeight: 2.25,
    followLookHeight: 1.38,
    dampingLambda: 9.2,
    wallCollisionPadding: 0.45,
    titleTourRadius: 38,
    titleTourHeight: 24,
    titleTourSpeed: 0.1,
  },

  player: {
    walkSpeed: 3.1,
    runSpeed: 6.8,
    jumpVelocity: 6.6,
    gravity: 19.6,
    collisionRadius: 0.42,
    boundsHalfWidth: 1020,
    boundsHalfLength: 1020,
    spawnPosition: { x: 0, y: 0, z: 0 },
    spawnYaw: Math.PI,
  },

  lighting: {
    sunElevationDeg: 22,
    sunAzimuthDeg: 224,
    sunColor: 0xffcf96,
    sunIntensity: 2.65,
    hemiSkyColor: 0x76b2e6,
    hemiGroundColor: 0x43362c,
    hemiIntensity: 0.78,
    fogColor: 0xc8d4e0,
    fogDensity: 0.00195,
    shadowBias: -0.00045,
    shadowNormalBias: 0.022,
  },

  world: {
    seed: 20261129,
    cityHalfExtentMeters: 1080, // 2,160m x 2,160m (> 2km x 2km)
    blockSizeMeters: 120,
    roadWidthMeters: 18,
    sidewalkWidthMeters: 4.5,
    oceanCoastlineX: 540, // East waterfront shoreline
    streamingDistanceMeters: 360,
    boulevardLengthMeters: 2160,
  },

  vehicles: {
    enterRadius: 4.6,
    maxTrafficVehicles: 14,
    maxParkedVehicles: 6,
    trafficCruiseSpeed: 12.5,
    trafficWrapRadius: 270,
    cameraFollowDistance: 7.4,
    cameraFollowHeight: 2.85,
    cameraLookHeight: 1.28,
  },

  audio: {
    masterVolume: 0.7,
    musicVolume: 0.45,
    sfxVolume: 0.8,
    muted: false,
  },
} as const;
