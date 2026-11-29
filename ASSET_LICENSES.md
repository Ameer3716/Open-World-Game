# Solis Coast — Asset Licenses & Provenance

All 3D models, textures, HDRIs, and audio assets used in **Solis Coast** must be either original procedural/authored works, CC0, CC-BY (with attribution below), or properly licensed commercial assets.

## Registered Assets (Stage 0)

| Asset | Author | URL | Licence | Attribution |
| --- | --- | --- | --- | --- |
| `ProceduralTextures.ts` (Asphalt, Concrete, Stucco, Contact Shadow) | Project Original | In-repo (`src/game/assets/ProceduralTextures.ts`) | Apache-2.0 | Original procedural CanvasTexture generator |
| `BaselineCharacter.ts` (Articulated Fallback Rig) | Project Original | In-repo (`src/game/player/BaselineCharacter.ts`) | Apache-2.0 | Original procedural Three.js geometry |
| `StageZeroWorld.ts` (Coastal Facades, Seawall, Streetlamps, Palms) | Project Original | In-repo (`src/game/world/StageZeroWorld.ts`) | Apache-2.0 | Original procedural Three.js geometry |
| `RoomEnvironment` IBL | Three.js Contributors | https://threejs.org | MIT | Three.js `RoomEnvironment` |

## Optional Production Assets (Place in `public/` when downloaded)

When downloading external CC0/CC-BY assets for Stage 0/Stage G slots, log each asset's source and licence in the table above:

1. `/public/models/player_base.glb` — Rigged humanoid base (`<= 10,000` triangles, Draco-compressed GLB with `Idle`, `Walk`, `Run`, `Jump` clips).
2. `/public/models/palm_royal.glb` — Coastal royal palm prop (`<= 2,500` triangles, Meshopt-compressed GLB).
3. `/public/textures/asphalt/asphalt_albedo.ktx2` — 1024px KTX2/Basis Universal asphalt surface texture.
4. `/public/textures/concrete/sidewalk_albedo.ktx2` — 1024px KTX2/Basis Universal coastal concrete slab texture.
5. `/public/hdri/coastal_sunset_1k.hdr` — 1K equirectangular coastal late-afternoon HDRI environment map.
