export type AssetCategory = 'model' | 'texture' | 'hdri' | 'audio';

export interface AssetManifestEntry {
  id: string;
  category: AssetCategory;
  path: string;
  fallbackType:
    | 'character'
    | 'asphalt_pbr'
    | 'concrete_pbr'
    | 'grass_pbr'
    | 'brick_pbr'
    | 'glass_pbr'
    | 'metal_pbr'
    | 'hdri_procedural'
    | 'prop_palmtree'
    | 'prop_foliage'
    | 'building_procedural'
    | 'vehicle'
    | 'audio_silent';
  compressed?: 'draco' | 'meshopt' | 'ktx2';
  maxTriangles?: number;
  requiredInStage: number;
  notes: string;
}

export const ASSET_MANIFEST: Record<string, AssetManifestEntry> = {
  player_base: {
    id: 'player_base',
    category: 'model',
    path: '/models/player_base.glb',
    fallbackType: 'character',
    compressed: 'draco',
    maxTriangles: 10000,
    requiredInStage: 0,
    notes: 'Base protagonist character rig with Idle/Walk/Run/Jump clips.',
  },
  road_asphalt_albedo: {
    id: 'road_asphalt_albedo',
    category: 'texture',
    path: '/textures/asphalt/asphalt_albedo.ktx2',
    fallbackType: 'asphalt_pbr',
    compressed: 'ktx2',
    requiredInStage: 0,
    notes: 'Tileable 1024px asphalt albedo + normal/roughness/AO.',
  },
  sidewalk_concrete_albedo: {
    id: 'sidewalk_concrete_albedo',
    category: 'texture',
    path: '/textures/concrete/sidewalk_albedo.ktx2',
    fallbackType: 'concrete_pbr',
    compressed: 'ktx2',
    requiredInStage: 0,
    notes: 'Tileable 1024px coastal concrete slab albedo + normal/roughness/AO.',
  },
  park_grass_albedo: {
    id: 'park_grass_albedo',
    category: 'texture',
    path: '/textures/vegetation/grass_albedo.ktx2',
    fallbackType: 'grass_pbr',
    compressed: 'ktx2',
    requiredInStage: 1,
    notes: 'Tileable 1024px coastal lawn grass albedo + normal/roughness.',
  },
  building_brick_albedo: {
    id: 'building_brick_albedo',
    category: 'texture',
    path: '/textures/brick/brick_facade_albedo.ktx2',
    fallbackType: 'brick_pbr',
    compressed: 'ktx2',
    requiredInStage: 1,
    notes: 'Tileable architectural brick masonry albedo + normal/roughness/AO.',
  },
  curtain_glass_albedo: {
    id: 'curtain_glass_albedo',
    category: 'texture',
    path: '/textures/glass/curtain_wall_albedo.ktx2',
    fallbackType: 'glass_pbr',
    compressed: 'ktx2',
    requiredInStage: 1,
    notes: 'High-rise curtain wall glass & mullion grid texture.',
  },
  industrial_metal_albedo: {
    id: 'industrial_metal_albedo',
    category: 'texture',
    path: '/textures/metal/corrugated_steel_albedo.ktx2',
    fallbackType: 'metal_pbr',
    compressed: 'ktx2',
    requiredInStage: 1,
    notes: 'Corrugated harbor siding albedo + normal/roughness.',
  },
  coastal_sunset_hdri: {
    id: 'coastal_sunset_hdri',
    category: 'hdri',
    path: '/hdri/coastal_sunset_1k.hdr',
    fallbackType: 'hdri_procedural',
    requiredInStage: 0,
    notes: '1K HDRI equirectangular environment map; falls back to PMREM RoomEnvironment.',
  },
  palm_royal: {
    id: 'palm_royal',
    category: 'model',
    path: '/models/palm_royal.glb',
    fallbackType: 'prop_palmtree',
    compressed: 'meshopt',
    maxTriangles: 2500,
    requiredInStage: 0,
    notes: 'Coastal royal palm tree prop for boulevard medians.',
  },
  broadleaf_tree: {
    id: 'broadleaf_tree',
    category: 'model',
    path: '/models/broadleaf_tree.glb',
    fallbackType: 'prop_foliage',
    compressed: 'meshopt',
    maxTriangles: 3200,
    requiredInStage: 1,
    notes: 'Coastal banyan/ficus broadleaf shade tree prop.',
  },
  street_bush: {
    id: 'street_bush',
    category: 'model',
    path: '/models/street_bush.glb',
    fallbackType: 'prop_foliage',
    compressed: 'meshopt',
    maxTriangles: 900,
    requiredInStage: 1,
    notes: 'Trimmed tropical hedge/shrub prop for parks and planters.',
  },
  building_tower_hero: {
    id: 'building_tower_hero',
    category: 'model',
    path: '/models/building_tower_hero.glb',
    fallbackType: 'building_procedural',
    compressed: 'meshopt',
    maxTriangles: 18000,
    requiredInStage: 1,
    notes: 'Downtown glass curtain-wall skyscraper architectural kit.',
  },
  vehicle_coupe: {
    id: 'vehicle_coupe',
    category: 'model',
    path: '/models/car_concept/CarConcept.gltf',
    fallbackType: 'vehicle',
    compressed: 'draco',
    maxTriangles: 14000,
    requiredInStage: 2,
    notes: 'Detailed PBR concept coupe (Draco+KTX2) with WheelFrontL/R & WheelRearL/R pivot nodes.',
  },
  vehicle_sedan: {
    id: 'vehicle_sedan',
    category: 'model',
    path: '/models/vehicle_sedan.glb',
    fallbackType: 'vehicle',
    compressed: 'draco',
    maxTriangles: 12000,
    requiredInStage: 2,
    notes: 'City sedan vehicle with wheel_FL/FR/RL/RR nodes.',
  },
  vehicle_suv: {
    id: 'vehicle_suv',
    category: 'model',
    path: '/models/vehicle_suv.glb',
    fallbackType: 'vehicle',
    compressed: 'draco',
    maxTriangles: 13000,
    requiredInStage: 2,
    notes: 'Coastal SUV vehicle with wheel_FL/FR/RL/RR nodes.',
  },
  vehicle_police: {
    id: 'vehicle_police',
    category: 'model',
    path: '/models/vehicle_police.glb',
    fallbackType: 'vehicle',
    compressed: 'draco',
    maxTriangles: 14000,
    requiredInStage: 2,
    notes: 'Solis Coast Police cruiser with emergency lightbar.',
  },
  vehicle_van: {
    id: 'vehicle_van',
    category: 'model',
    path: '/models/vehicle_van.glb',
    fallbackType: 'vehicle',
    compressed: 'draco',
    maxTriangles: 12000,
    requiredInStage: 2,
    notes: 'Harbor cargo delivery van.',
  },
};

export function getManifestEntry(id: string): AssetManifestEntry | undefined {
  return ASSET_MANIFEST[id];
}

export function listStageAssets(stage: number): AssetManifestEntry[] {
  return Object.values(ASSET_MANIFEST).filter((entry) => entry.requiredInStage <= stage);
}
