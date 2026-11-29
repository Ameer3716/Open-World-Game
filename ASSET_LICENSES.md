# Solis Coast — Asset Licenses & Provenance

All 3D models, textures, HDRIs, and audio assets used in **Solis Coast** are either original in-repository procedural works, MIT-licensed Three.js utilities, or optional external CC0 / CC-BY assets placed into `/public/`.

## Active In-Repo Procedural & Engine Assets

| Asset | Author | Location / URL | License | Attribution |
| --- | --- | --- | --- | --- |
| `ProceduralTextures.ts` (Asphalt, Concrete, Grass, Brick, Curtain Glass, Metal PBR sets + Foliage, Signage, Bark, Stucco, Contact Shadow) | Project Original | In-repo (`src/game/assets/ProceduralTextures.ts`) | Apache-2.0 | Original procedural CanvasTexture + Sobel normal/roughness/AO generator |
| `CityGeometryKit.ts` (Chamfered towers, curbs, window bays, balconies, HVAC units, roofs, foliage crowns, benches, traffic masts, cables) | Project Original | In-repo (`src/game/world/CityGeometryKit.ts`) | Apache-2.0 | Original procedural Three.js geometry builders |
| `CityWorld.ts` & `WeatherSystem.ts` | Project Original | In-repo (`src/game/world/CityWorld.ts`, `src/game/world/WeatherSystem.ts`) | Apache-2.0 | Original procedural Three.js open-world & weather geometry |
| `VehicleFactory.ts` (2-level LOD sculpted automotive fallbacks & spoked rims) | Project Original | In-repo (`src/game/vehicles/VehicleFactory.ts`) | Apache-2.0 | Original procedural Three.js vehicle geometry |
| `BaselineCharacter.ts` (Sculpted articulated fallback rig) | Project Original | In-repo (`src/game/player/BaselineCharacter.ts`) | Apache-2.0 | Original procedural Three.js character geometry |
| `RoomEnvironment` IBL | Three.js Contributors | https://threejs.org | MIT | Three.js `RoomEnvironment` |

## Optional Production External Assets (Currently Not Present in `/public/`)

The asset manifest (`src/game/assets/AssetManifest.ts`) actively probes the following 17 external files on startup and cleanly activates the procedural fallbacks above while they remain unpopulated:

1. `/public/models/player_base.glb` — Rigged humanoid base (`<= 10,000` triangles, Draco-compressed GLB with `Idle`, `Walk`, `Run`, `Jump` clips).
2. `/public/models/palm_royal.glb` — Coastal royal palm prop (`<= 2,500` triangles, Meshopt-compressed GLB).
3. `/public/models/broadleaf_tree.glb` — Broadleaf canopy shade tree (`<= 3,000` triangles, Meshopt-compressed GLB).
4. `/public/models/street_bush.glb` — Street shrub cluster (`<= 1,200` triangles, Meshopt-compressed GLB).
5. `/public/models/building_tower_hero.glb` — Landmark architectural high-rise (`<= 8,000` triangles, Draco-compressed GLB).
6. `/public/models/vehicle_coupe.glb` — Sports coupe with `wheel_FL/FR/RL/RR` nodes (`<= 15,000` triangles, Draco-compressed GLB).
7. `/public/models/vehicle_sedan.glb` — Mid-size sedan (`<= 15,000` triangles, Draco-compressed GLB).
8. `/public/models/vehicle_suv.glb` — Full-size SUV (`<= 15,000` triangles, Draco-compressed GLB).
9. `/public/models/vehicle_police.glb` — Police interceptor (`<= 15,000` triangles, Draco-compressed GLB).
10. `/public/models/vehicle_van.glb` — Cargo van (`<= 15,000` triangles, Draco-compressed GLB).
11. `/public/textures/asphalt/asphalt_albedo.ktx2` — 1024px KTX2/Basis Universal asphalt texture.
12. `/public/textures/concrete/sidewalk_albedo.ktx2` — 1024px KTX2/Basis Universal sidewalk concrete texture.
13. `/public/textures/vegetation/grass_albedo.ktx2` — 1024px KTX2/Basis Universal park grass texture.
14. `/public/textures/brick/brick_facade_albedo.ktx2` — 1024px KTX2/Basis Universal brick facade texture.
15. `/public/textures/glass/curtain_wall_albedo.ktx2` — 1024px KTX2/Basis Universal curtain-wall glass texture.
16. `/public/textures/metal/corrugated_steel_albedo.ktx2` — 1024px KTX2/Basis Universal corrugated metal texture.
17. `/public/hdri/coastal_sunset_1k.hdr` — 1K equirectangular coastal HDRI environment map.
