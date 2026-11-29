export type QualityLevel = 'low' | 'medium' | 'high';
export type RenderBackendType = 'webgpu' | 'webgl2';
export type GameLifecycleState = 'title' | 'playing' | 'paused';
export type DistrictId = 'downtown' | 'suburbs' | 'docks';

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
    envMapIntensity: 0.78,
    npcDensity: 0.35,
    trafficDensity: 0.35,
  },
  medium: {
    label: 'Medium',
    maxPixelRatio: 1.25,
    minResolutionScale: 0.7,
    maxResolutionScale: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowDistance: 85,
    drawDistance: 360,
    chunkStreamRadius: 3,
    textureMaxAnisotropy: 4,
    textureSize: 1024,
    ambientOcclusion: true,
    bloom: false,
    ssr: false,
    filmGrain: false,
    envMapIntensity: 0.92,
    npcDensity: 0.65,
    trafficDensity: 0.65,
  },
  high: {
    label: 'High',
    maxPixelRatio: 1.5,
    minResolutionScale: 0.75,
    maxResolutionScale: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowDistance: 110,
    drawDistance: 520,
    chunkStreamRadius: 3,
    textureMaxAnisotropy: 8,
    textureSize: 1024,
    ambientOcclusion: true,
    bloom: true,
    ssr: true,
    filmGrain: false,
    envMapIntensity: 1.05,
    npcDensity: 1.0,
    trafficDensity: 1.0,
  },
};

export const GAME_CONFIG = {
  title: 'Solis Coast',
  stage: 1,

  rendering: {
    defaultQuality: 'high' as QualityLevel,
    hardPixelRatioCap: 1.5,
    preferWebGPU: true,
    toneMappingExposure: 1.08,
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
    targetTriangleBudgetHigh: 500_000,
    targetTriangleBudgetLow: 200_000,
    targetDrawCallMax: 300,
  },

  camera: {
    fov: 56,
    near: 0.15,
    far: 950,
    followDistance: 5.8,
    followHeight: 2.35,
    followLookHeight: 1.38,
    dampingLambda: 9.0,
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
    sunElevationDeg: 26,
    sunAzimuthDeg: 224,
    sunColor: 0xffd7a8,
    sunIntensity: 2.45,
    hemiSkyColor: 0x7cb8e8,
    hemiGroundColor: 0x3b332b,
    hemiIntensity: 0.74,
    fogColor: 0xc2d5e6,
    fogDensity: 0.0021,
    shadowBias: -0.0005,
    shadowNormalBias: 0.02,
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

  audio: {
    masterVolume: 0.7,
    musicVolume: 0.45,
    sfxVolume: 0.8,
    muted: false,
  },
} as const;
