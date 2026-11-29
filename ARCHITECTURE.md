# Solis Coast — Architecture Documentation

## 1. Project Folder Structure

```
project/
├── public/
│   ├── models/                 # Optional GLTF / GLB models (Draco / Meshopt compressed)
│   ├── textures/               # Optional KTX2 / Basis Universal textures by material category
│   │   ├── asphalt/
│   │   ├── concrete/
│   │   ├── vegetation/
│   │   ├── brick/
│   │   ├── glass/
│   │   ├── metal/
│   │   ├── wood/
│   │   └── character/
│   ├── hdri/                   # Optional equirectangular HDR/EXR environment maps
│   └── audio/                  # Optional OGG / MP3 / WAV audio assets
├── src/
│   ├── game/
│   │   ├── config/             # Centralized tunable constants, quality presets, time-of-day & weather (config.ts)
│   │   ├── core/               # RendererManager, PostProcessingPipeline, GameLoop, GameEngine, LightingRig, PerformanceMonitor
│   │   ├── assets/             # AssetManifest, AssetManager, ProceduralTextures (Sobel normal/roughness/AO PBR maps)
│   │   ├── world/              # CityWorld instanced chunk streamer, CityGeometryKit, WeatherSystem, cityLayoutMath
│   │   ├── player/             # BaselineCharacter (sculpted jacket/trousers/sneakers + GLB AnimationMixer loader)
│   │   ├── vehicles/           # VehicleFactory (2-level LOD + wheel_FL/FR/RL/RR rig), VehicleManager, vehiclePhysicsMath
│   │   └── ui-bridge/          # 10 Hz throttled state snapshot bridge to React
│   ├── ui/
│   │   ├── components/         # SettingsModal (Quality, Time of Day, Weather, Asset status)
│   │   ├── screens/            # TitleScreen, PauseModal
│   │   └── hud/                # FoundationHud & City Radar Minimap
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

## 3. Renderer & Post-Processing Architecture

`RendererManager.ts` and `PostProcessingPipeline.ts` implement a WebGPU-first pipeline with automatic WebGL 2 compatibility fallback:

1. **Capability Detection**: Probes GPU renderer string (`detectSoftwareWebGL`) and `navigator.gpu.requestAdapter()`.
2. **Primary Backend (`WebGPURenderer`)**: Dynamically imports `three/webgpu`, initializes `WebGPURenderer`, and builds a `RenderPipeline` (`pass(scene, camera)` + `bloom`) when a hardware WebGPU adapter is available.
3. **Compatibility Fallback (`WebGLRenderer`)**: Falls back seamlessly to WebGL 2 + `EffectComposer` (`RenderPass` + subtle `UnrealBloomPass` + `OutputPass`) when WebGPU is unavailable or disabled on software GL.
4. **Shared Scene & Color Pipeline**: Both backends render the same `THREE.Scene`, `ACESFilmicToneMapping`, `SRGBColorSpace`, `MeshStandardMaterial` / `MeshPhysicalMaterial`, and immediate equirectangular sky IBL upgraded asynchronously to `RoomEnvironment` / HDRI.
5. **Adaptive Resolution & Caps**: Hard-caps pixel ratio at `1.5`, applies quality preset ceilings (`Low: 1.0`, `Medium: 1.25`, `High: 1.5`), and dynamically scales rendering resolution via `PerformanceMonitor` when FPS drops below `36 FPS` or recovers above `56 FPS`.

## 4. Asset Loading, PBR Procedural Generation & Fallbacks

- **Centralized Manifest (`AssetManifest.ts`)**: Declares all 17 optional model, texture, and HDRI slots with compression metadata (`draco`, `meshopt`, `ktx2`) and triangle budgets.
- **Loaders (`AssetManager.ts`)**: Configures `GLTFLoader` with `DRACOLoader`, `MeshoptDecoder`, `KTX2Loader`, `HDRLoader`, `TextureLoader`, and `AnimationMixer` tracking, plus negative-probe path caching (`missingPaths`) so missing files log once. Draco and KTX2 transcoders are vendored locally under `public/libs/draco/` and `public/libs/basis/` (paths in `GAME_CONFIG.rendering`); on the WebGPU backend (no `WebGLRenderer`) `configureKtx2Support` probes a throwaway WebGL2 context for compressed-format support instead of CDN detectSupport.
- **PBR Procedural Texture Synthesis (`ProceduralTextures.ts`)**: Generates tileable sRGB `map`, Sobel tangent-space `normalMap`, `roughnessMap`, `aoMap`, and `bumpMap` channels for asphalt, concrete sidewalks, grass turf, running-bond brick, curtain-wall glass, and corrugated metal, plus foliage cluster cards, signage atlases, palm bark normals, and radial contact shadows.

## 5. Open-World City, Vehicles & Player Systems

- **Open-World City (`CityWorld.ts`, `CityGeometryKit.ts`, `WeatherSystem.ts`, `cityLayoutMath.ts`)**: Deterministic `2,160m × 2,160m` (`120m` city blocks, `18m` avenues, `4.5m` sidewalks) metropolitan basin spanning **Downtown Core**, **Palmview Suburbs**, and **Solis Docks & Bayfront**. Batched into `35` shared `InstancedMesh` pools for seamless roads, crosswalks, stop bars, double-yellow centerlines, lane dashes, manholes, beveled perimeter granite curbs, chamfered curtain-wall towers, brick/stucco buildings with 3D recessed window bay frames & balconies, pitched terracotta roofs, barrel-vault warehouses, rooftop HVAC units, traffic signal masts, streetlights, utility poles + sagging catenary cables, park benches, ringed royal palms, broadleaf canopy trees, and shrubs, plus dynamic `Rain` wet-road clearcoat and instanced falling rain streaks.
- **Vehicles (`VehicleFactory.ts` & `VehicleManager.ts`)**: `vehicle_coupe` loads the real PBR `CarConcept.gltf` (Draco + KTX2/Basis Universal, ~97 meshes, full interior: dash, pedals, steering wheel, glass with transmission, emissive lamp clusters). `VehicleFactory` normalizes the GLB (uniform scale to archetype length, footprint recenter, ground offset), wraps each `WheelFrontL/R` / `WheelRearL/R` node in a steer pivot (yaw) → spin group (roll) hierarchy so existing driving physics and wheel animation are preserved, clones per-vehicle paint/brake/headlight materials, and adds a procedural silhouette `LOD1` plus a contact-shadow blob. `vehicle_sedan|suv|police|van` still resolve to `/models/vehicle_*.glb` and use the procedural 2-level `THREE.LOD` automotive fallback (extruded beveled body shells, wheel-arch flares, clearcoat smoked cabin glass, interior cabin, sculpted bumpers/grille/exhausts, `LatheGeometry` tires, 5-spoke alloy rims, brake calipers, night/rain headlight `SpotLight`) until real GLBs are supplied. 19 parked + cruising traffic vehicles total.
- **Player & Camera Collision (`BaselineCharacter.ts` & `GameEngine.ts`)**: Attempts `/models/player_base.glb` load with `AnimationMixer`; falls back to a sculpted articulated human rig (extruded jacket torso, collar, tapered trousers, rolled sleeves, rimmed sunglasses, two-tone sneakers) with walk/run gait, jump arc, circle-vs-AABB collision sliding, and third-person camera wall pull-in.
