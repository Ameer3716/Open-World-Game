# Solis Coast — Architecture Documentation

## 1. Project Folder Structure

```
project/
├── public/
│   ├── models/                 # GLTF / GLB models (Draco / Meshopt compressed)
│   ├── textures/               # KTX2 / Basis Universal textures by material category
│   │   ├── asphalt/
│   │   ├── concrete/
│   │   ├── brick/
│   │   ├── glass/
│   │   ├── metal/
│   │   ├── wood/
│   │   ├── vegetation/
│   │   └── character/
│   ├── hdri/                   # Equirectangular HDR/EXR environment maps
│   └── audio/                  # OGG / MP3 / WAV audio assets
├── src/
│   ├── game/
│   │   ├── config/             # Centralized tunable constants & quality presets (config.ts)
│   │   ├── core/               # RendererManager, GameLoop, GameEngine, LightingRig, PerformanceMonitor
│   │   ├── assets/             # AssetManifest, AssetManager, ProceduralTextures
│   │   ├── world/              # CityWorld chunk streamer & deterministic cityLayoutMath
│   │   ├── player/             # BaselineCharacter (and Stage 1+ full player controller)
│   │   ├── ui-bridge/          # 10 Hz throttled state snapshot bridge to React
│   │   ├── vehicles/           # Reserved for Stage 2
│   │   ├── npc/                # Reserved for Stage 3
│   │   ├── combat/             # Reserved for Stage 4
│   │   ├── police/             # Reserved for Stage 6
│   │   ├── missions/           # Reserved for Stage 6
│   │   ├── shops/              # Reserved for Stage 5
│   │   ├── audio/              # Reserved for Stage 8
│   │   └── save/               # Reserved for Stage 8
│   ├── ui/
│   │   ├── components/         # SettingsModal and reusable UI controls
│   │   ├── screens/            # TitleScreen, PauseModal
│   │   ├── hud/                # FoundationHud
│   │   └── controls/           # Reserved for Stage 1+ mobile touch controls
│   ├── App.tsx                 # Thin React shell mounting GameEngine outside reconciliation
│   └── main.tsx
├── ARCHITECTURE.md
├── ASSET_LICENSES.md
├── package.json
├── vite.config.ts
└── tsconfig.json
```

## 2. Game Loop & Framework Separation

- **Strict Separation**: React owns only UI overlays (`TitleScreen`, `FoundationHud`, `PauseModal`, `SettingsModal`). All 3D scene objects, simulation ticks, input handling, and rendering live in plain TypeScript classes under `src/game/`.
- **Fixed Timestep (`GameLoop.ts`)**: Frame `rawDt` is clamped to `GAME_CONFIG.simulation.maxFrameDeltaSec` (`0.05s`) and stepped using a fixed `1/60s` (`0.0167s`) accumulator capped at `4` substeps per frame.
- **Visibility Pausing**: `document.visibilitychange` automatically pauses simulation stepping when the tab or app is hidden and resets timestamps upon resume to prevent physics jumps.
- **Software WebGL Pacing**: On software WebGL contexts (SwiftShader/llvmpipe), `GameLoop` paces frames via `afterDraw()` (`gl.fenceSync`) instead of back-to-back `requestAnimationFrame` calls so CPU rendering never starves the UI thread.
- **UI Bridge (`UIBridge.ts`)**: Pushes immutable `GameSnapshot` objects to React subscribers at most **10 times per second** (`100ms` minimum interval), or immediately on discrete lifecycle changes (`title` / `playing` / `paused`).

## 3. Renderer Architecture

`RendererManager.ts` implements a WebGPU-first pipeline with automatic WebGL 2 compatibility fallback:

1. **Capability Detection**: Probes GPU renderer string (`detectSoftwareWebGL`) and `navigator.gpu.requestAdapter()`.
2. **Primary Backend (`WebGPURenderer`)**: Dynamically imports `three/webgpu` and initializes `WebGPURenderer` when a hardware WebGPU adapter is verified.
3. **Compatibility Fallback (`WebGLRenderer`)**: Falls back seamlessly to WebGL 2 when WebGPU is unavailable, unverified, or running in software-rasterized environments.
4. **Shared Scene & Color Pipeline**: Both backends render the same `THREE.Scene`, `ACESFilmicToneMapping`, `SRGBColorSpace`, and `MeshStandardMaterial` / `MeshPhysicalMaterial` assets.
5. **Adaptive Resolution & Caps**: Hard-caps pixel ratio at `1.5`, applies quality preset ceilings (`Low: 1.0`, `Medium: 1.25`, `High: 1.5`), and dynamically scales rendering resolution via `PerformanceMonitor` when FPS drops below `36 FPS` or recovers above `56 FPS`.

## 4. Asset Loading & Fallback System

- **Centralized Manifest (`AssetManifest.ts`)**: Declares every model, texture, HDRI, and audio asset with compression metadata (`draco`, `meshopt`, `ktx2`) and triangle budgets.
- **Loaders (`AssetManager.ts`)**: Configures `GLTFLoader` with `DRACOLoader`, `MeshoptDecoder`, `KTX2Loader`, `RGBELoader`, `TextureLoader`, and `AnimationMixer` tracking.
- **Caching & Disposal**: Loaded models and textures are cached in `Map` registries and cleanly disposed on teardown.
- **Zero-Crash Missing Asset Guarantee**: Every `loadModel`, `loadPbrTextureSet`, and `loadHdriEnvironment` call probes availability first, logs a warning if missing, records fallback status for the Settings inspector, and synthesizes calibrated procedural PBR geometry/textures (`ProceduralTextures.ts` & `RoomEnvironment` IBL).

## 5. Open-World City & Player Systems

- **Open-World City (`CityWorld.ts` & `cityLayoutMath.ts`)**: Deterministic `2,160m × 2,160m` (`120m` city blocks, `18m` avenues, `4.5m` sidewalks) metropolitan basin spanning **Downtown Core**, **Palmview Suburbs**, and **Solis Docks & Bayfront**. Uses chunk-based streaming (`chunkStreamRadius` per quality preset) batched into shared global `InstancedMesh` pools for roads, sidewalks, parks, crosswalks, lane dashes, multi-part buildings (skyscrapers with setbacks, offices, shops, residential balconies, warehouses, gas stations, hospital, police HQ), streetlights, harbor piers, and royal palms, paired with an outer-ring horizon skyline silhouette.
- **Player & Camera Collision (`BaselineCharacter.ts` & `GameEngine.ts`)**: Attempts `/models/player_base.glb` load with `AnimationMixer`; falls back to a 12-part articulated human rig with walk/run gait, jump arc, grounded contact shadow, dynamic sidewalk-vs-road elevation, circle-vs-AABB building collision sliding (`resolveCircleRectCollisions`), and third-person camera wall pull-in (`clampCameraOutsideColliders`).

## 6. Extension Guides (Prepared for Stages 1–9)

- **Adding a Vehicle (Stage 2)**: Register the `.glb` in `AssetManifest.ts`, place compressed geometry in `/public/models/`, preserve node names (`wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR`, `door_L`, `door_R`), and add handling parameters to `config.ts`.
- **Adding a Weapon (Stage 4)**: Add weapon stats to `config.ts`, register mesh/muzzle assets in `AssetManifest.ts`, and load through `AssetManager.loadModel()`.
- **Adding a Shop (Stage 5)**: Register store metadata and pricing in `config.ts` and bind shop UI state through `UIBridge`.
- **Adding a Character Model (Stage 1 / Stage 7)**: Place the rigged `.glb` (`<= 10,000` triangles) in `/public/models/`, register its ID in `AssetManifest.ts`, and pass its `AnimationClip[]` into `AssetManager.createMixer(root)`.
