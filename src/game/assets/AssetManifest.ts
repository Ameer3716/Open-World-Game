export type AssetCategory = 'model' | 'texture' | 'hdri' | 'audio';

export interface AssetManifestEntry {
  id: string;
  category: AssetCategory;
  path: string;
  fallbackType: 'character' | 'asphalt_pbr' | 'concrete_pbr' | 'hdri_procedural' | 'prop_palmtree' | 'audio_silent';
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
    notes: 'Tileable 1024px asphalt albedo with aggregate grain.',
  },
  sidewalk_concrete_albedo: {
    id: 'sidewalk_concrete_albedo',
    category: 'texture',
    path: '/textures/concrete/sidewalk_albedo.ktx2',
    fallbackType: 'concrete_pbr',
    compressed: 'ktx2',
    requiredInStage: 0,
    notes: 'Tileable 1024px coastal concrete slab albedo.',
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
};

export function getManifestEntry(id: string): AssetManifestEntry | undefined {
  return ASSET_MANIFEST[id];
}

export function listStageAssets(stage: number): AssetManifestEntry[] {
  return Object.values(ASSET_MANIFEST).filter((entry) => entry.requiredInStage <= stage);
}
