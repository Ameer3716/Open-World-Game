import { GAME_CONFIG, type DistrictId } from '../config/config';

export type BuildingCategory =
  | 'skyscraper'
  | 'office'
  | 'residential'
  | 'shop'
  | 'warehouse'
  | 'hospital'
  | 'police'
  | 'gas_station'
  | 'park';

export interface BuildingFootprint {
  id: string;
  category: BuildingCategory;
  district: DistrictId;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  height: number;
  wallColor: number;
  glassColor: number;
  accentColor: number;
  hasSetback: boolean;
  hasBalconies: boolean;
  hasAwning: boolean;
}

export interface CityBlockPlan {
  cx: number;
  cz: number;
  key: string;
  district: DistrictId;
  isWater: boolean;
  isPark: boolean;
  isPlaza: boolean;
  centerX: number;
  centerZ: number;
  buildings: BuildingFootprint[];
}

export interface RectCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export function hashCoords(seed: number, cx: number, cz: number, salt = 0): number {
  let h = (seed ^ Math.imul(cx, 374761393) ^ Math.imul(cz, 668265263) ^ Math.imul(salt, 1442695041)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function worldToChunkCoords(x: number, z: number): { cx: number; cz: number } {
  const size = GAME_CONFIG.world.blockSizeMeters;
  return {
    cx: Math.round(x / size),
    cz: Math.round(z / size),
  };
}

export function getDistrictForBlock(cx: number, cz: number): DistrictId {
  const blockSize = GAME_CONFIG.world.blockSizeMeters;
  const worldX = cx * blockSize;
  const worldZ = cz * blockSize;

  // East waterfront & southern harbor form the Docks district
  if (worldX >= 240 || (worldX >= 120 && worldZ >= 180)) {
    return 'docks';
  }
  // Central metropolitan core forms Downtown
  if (Math.abs(worldX) <= 260 && Math.abs(worldZ) <= 300) {
    return 'downtown';
  }
  return 'suburbs';
}

export function getDistrictDisplayName(district: DistrictId): string {
  if (district === 'downtown') return 'Downtown Core';
  if (district === 'docks') return 'Solis Docks & Bayfront';
  return 'Palmview Suburbs';
}

export function isWaterBlock(cx: number): boolean {
  const worldX = cx * GAME_CONFIG.world.blockSizeMeters;
  return worldX > GAME_CONFIG.world.oceanCoastlineX;
}

export function getActiveChunkCoords(
  centerX: number,
  centerZ: number,
  radiusChunks: number,
): Array<{ cx: number; cz: number; key: string }> {
  const { cx: baseCx, cz: baseCz } = worldToChunkCoords(centerX, centerZ);
  const maxBlockIndex = Math.floor(GAME_CONFIG.world.cityHalfExtentMeters / GAME_CONFIG.world.blockSizeMeters);
  const list: Array<{ cx: number; cz: number; key: string }> = [];

  for (let dz = -radiusChunks; dz <= radiusChunks; dz++) {
    for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
      const cx = baseCx + dx;
      const cz = baseCz + dz;
      if (Math.abs(cx) > maxBlockIndex || Math.abs(cz) > maxBlockIndex) continue;
      list.push({ cx, cz, key: chunkKey(cx, cz) });
    }
  }
  return list;
}

const DOWNTOWN_WALLS = [0xcfd6dc, 0xd8cbb8, 0xb8c2cc, 0xd4d0c8, 0x9ca7b3];
const DOWNTOWN_GLASS = [0x1c4a63, 0x225670, 0x183d54, 0x2c6078];
const SUBURB_WALLS = [0xe8dcc8, 0xdccbb8, 0xe2d5c4, 0xd4c7b4, 0xcacfd4];
const WAREHOUSE_WALLS = [0x8c877f, 0x737b84, 0x9c8b78, 0x6f747a];

export function generateBlockPlan(cx: number, cz: number, seed = GAME_CONFIG.world.seed): CityBlockPlan {
  const blockSize = GAME_CONFIG.world.blockSizeMeters;
  const roadW = GAME_CONFIG.world.roadWidthMeters;
  const buildableSpan = blockSize - roadW - GAME_CONFIG.world.sidewalkWidthMeters * 2;
  const centerX = cx * blockSize;
  const centerZ = cz * blockSize;
  const key = chunkKey(cx, cz);
  const district = getDistrictForBlock(cx, cz);
  const water = isWaterBlock(cx);

  if (water) {
    return {
      cx,
      cz,
      key,
      district: 'docks',
      isWater: true,
      isPark: false,
      isPlaza: false,
      centerX,
      centerZ,
      buildings: [],
    };
  }

  // Hero civic landmarks placed deterministically near center
  if (cx === 0 && cz === 0) {
    // Central downtown plaza block stays open around spawn intersection
    return {
      cx,
      cz,
      key,
      district: 'downtown',
      isWater: false,
      isPark: true,
      isPlaza: true,
      centerX,
      centerZ,
      buildings: [
        {
          id: `${key}:landmark_tower`,
          category: 'skyscraper',
          district: 'downtown',
          centerX: centerX - 24,
          centerZ: centerZ - 24,
          width: 30,
          depth: 30,
          height: 68,
          wallColor: 0xc8d2dc,
          glassColor: 0x1b5270,
          accentColor: 0xf59e0b,
          hasSetback: true,
          hasBalconies: false,
          hasAwning: true,
        },
        {
          id: `${key}:landmark_boutique`,
          category: 'shop',
          district: 'downtown',
          centerX: centerX + 24,
          centerZ: centerZ - 22,
          width: 28,
          depth: 24,
          height: 18,
          wallColor: 0xe2d5c1,
          glassColor: 0x245c75,
          accentColor: 0xffa74f,
          hasSetback: false,
          hasBalconies: true,
          hasAwning: true,
        },
      ],
    };
  }

  // Dedicated Hospital & Police Station near downtown edge
  if (cx === -1 && cz === 0) {
    return {
      cx,
      cz,
      key,
      district: 'downtown',
      isWater: false,
      isPark: false,
      isPlaza: false,
      centerX,
      centerZ,
      buildings: [
        {
          id: `${key}:hospital`,
          category: 'hospital',
          district: 'downtown',
          centerX: centerX - 18,
          centerZ: centerZ,
          width: 44,
          depth: 58,
          height: 30,
          wallColor: 0xeaf0f4,
          glassColor: 0x256888,
          accentColor: 0xef4444,
          hasSetback: true,
          hasBalconies: false,
          hasAwning: true,
        },
        {
          id: `${key}:med_annex`,
          category: 'office',
          district: 'downtown',
          centerX: centerX + 26,
          centerZ: centerZ + 12,
          width: 28,
          depth: 34,
          height: 20,
          wallColor: 0xd4dce3,
          glassColor: 0x1e4c61,
          accentColor: 0x38bdf8,
          hasSetback: false,
          hasBalconies: false,
          hasAwning: true,
        },
      ],
    };
  }

  if (cx === 1 && cz === -1) {
    return {
      cx,
      cz,
      key,
      district: 'downtown',
      isWater: false,
      isPark: false,
      isPlaza: false,
      centerX,
      centerZ,
      buildings: [
        {
          id: `${key}:police_hq`,
          category: 'police',
          district: 'downtown',
          centerX: centerX,
          centerZ: centerZ - 14,
          width: 56,
          depth: 42,
          height: 24,
          wallColor: 0xc2ccd6,
          glassColor: 0x1a3e56,
          accentColor: 0x3b82f6,
          hasSetback: true,
          hasBalconies: false,
          hasAwning: true,
        },
      ],
    };
  }

  const rPark = hashCoords(seed, cx, cz, 1);
  if (rPark < 0.13 && !(cx === 0 && cz === 0)) {
    return {
      cx,
      cz,
      key,
      district,
      isWater: false,
      isPark: true,
      isPlaza: false,
      centerX,
      centerZ,
      buildings: [],
    };
  }

  const buildings: BuildingFootprint[] = [];
  const halfSpan = buildableSpan * 0.5;
  const slots = [
    { ox: -halfSpan * 0.5, oz: -halfSpan * 0.5 },
    { ox: halfSpan * 0.5, oz: -halfSpan * 0.5 },
    { ox: -halfSpan * 0.5, oz: halfSpan * 0.5 },
    { ox: halfSpan * 0.5, oz: halfSpan * 0.5 },
  ];

  // Downtown sometimes merges two slots into a signature skyscraper footprint
  const mergePair = district === 'downtown' && hashCoords(seed, cx, cz, 2) < 0.45;
  const activeSlots = mergePair
    ? [
        { ox: 0, oz: -halfSpan * 0.52, wide: true },
        { ox: -halfSpan * 0.5, oz: halfSpan * 0.5, wide: false },
        { ox: halfSpan * 0.5, oz: halfSpan * 0.5, wide: false },
      ]
    : slots.map((s) => ({ ...s, wide: false }));

  activeSlots.forEach((slot, idx) => {
    const r1 = hashCoords(seed, cx, cz, 10 + idx * 7);
    const r2 = hashCoords(seed, cx, cz, 11 + idx * 7);
    const r3 = hashCoords(seed, cx, cz, 12 + idx * 7);

    // Leave occasional courtyard / parking lot open
    if (r1 < 0.1) return;

    const maxW = slot.wide ? buildableSpan * 0.86 : buildableSpan * 0.41;
    const maxD = buildableSpan * 0.41;
    const width = Math.round(maxW * (0.76 + r2 * 0.2));
    const depth = Math.round(maxD * (0.74 + r3 * 0.22));

    let category: BuildingCategory = 'office';
    let height = 22;
    let wallColor = DOWNTOWN_WALLS[Math.floor(r2 * DOWNTOWN_WALLS.length)];
    let glassColor = DOWNTOWN_GLASS[Math.floor(r3 * DOWNTOWN_GLASS.length)];
    let accentColor = 0xffa74f;
    let hasSetback = false;
    let hasBalconies = false;
    let hasAwning = true;

    if (district === 'downtown') {
      const isSky = r1 > 0.48;
      category = isSky ? 'skyscraper' : r1 > 0.22 ? 'office' : 'shop';
      height = isSky ? Math.round(38 + r2 * 44) : Math.round(16 + r2 * 18);
      hasSetback = isSky && r3 > 0.35;
      hasBalconies = !isSky && r3 > 0.45;
    } else if (district === 'docks') {
      if (r1 < 0.18) {
        category = 'gas_station';
        height = 6.5;
        wallColor = 0xdfe4ea;
        accentColor = 0xf59e0b;
        hasAwning = true;
      } else {
        category = r1 > 0.35 ? 'warehouse' : 'office';
        height = category === 'warehouse' ? Math.round(9 + r2 * 6) : Math.round(12 + r2 * 8);
        wallColor = WAREHOUSE_WALLS[Math.floor(r2 * WAREHOUSE_WALLS.length)];
        hasAwning = false;
      }
    } else {
      // Suburbs
      if (r1 < 0.14) {
        category = 'gas_station';
        height = 6.2;
        wallColor = 0xe8ecf0;
        accentColor = 0x10b981;
      } else if (r1 < 0.42) {
        category = 'shop';
        height = Math.round(7 + r2 * 5);
        wallColor = SUBURB_WALLS[Math.floor(r2 * SUBURB_WALLS.length)];
        hasAwning = true;
      } else {
        category = 'residential';
        height = Math.round(9 + r2 * 11);
        wallColor = SUBURB_WALLS[Math.floor(r2 * SUBURB_WALLS.length)];
        hasBalconies = r3 > 0.4;
        hasAwning = false;
      }
    }

    buildings.push({
      id: `${key}:b${idx}`,
      category,
      district,
      centerX: centerX + slot.ox,
      centerZ: centerZ + slot.oz,
      width,
      depth,
      height,
      wallColor,
      glassColor,
      accentColor,
      hasSetback,
      hasBalconies,
      hasAwning,
    });
  });

  return {
    cx,
    cz,
    key,
    district,
    isWater: false,
    isPark: false,
    isPlaza: false,
    centerX,
    centerZ,
    buildings,
  };
}

export function buildingToCollider(b: BuildingFootprint): RectCollider {
  return {
    minX: b.centerX - b.width * 0.5,
    maxX: b.centerX + b.width * 0.5,
    minZ: b.centerZ - b.depth * 0.5,
    maxZ: b.centerZ + b.depth * 0.5,
    height: b.height,
  };
}

export function resolveCircleRectCollisions(
  x: number,
  z: number,
  radius: number,
  colliders: readonly RectCollider[],
): { x: number; z: number; collided: boolean } {
  let px = x;
  let pz = z;
  let collided = false;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const closestX = Math.max(c.minX, Math.min(px, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(pz, c.maxZ));
      const dx = px - closestX;
      const dz = pz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        collided = true;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          px += (dx / dist) * push;
          pz += (dz / dist) * push;
        } else {
          // Inside AABB fallback: push out via nearest edge
          const penLeft = Math.abs(px - c.minX);
          const penRight = Math.abs(c.maxX - px);
          const penTop = Math.abs(pz - c.minZ);
          const penBottom = Math.abs(c.maxZ - pz);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) px = c.minX - radius;
          else if (minPen === penRight) px = c.maxX + radius;
          else if (minPen === penTop) pz = c.minZ - radius;
          else pz = c.maxZ + radius;
        }
      }
    }
  }

  return { x: px, z: pz, collided };
}

export function clampCameraOutsideColliders(
  anchorX: number,
  anchorY: number,
  anchorZ: number,
  camX: number,
  camY: number,
  camZ: number,
  colliders: readonly RectCollider[],
  padding: number = GAME_CONFIG.camera.wallCollisionPadding,
): { x: number; y: number; z: number } {
  let bestT = 1.0;
  const dx = camX - anchorX;
  const dy = camY - anchorY;
  const dz = camZ - anchorZ;

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    // Slab ray/segment intersection against expanded AABB
    const minX = c.minX - padding;
    const maxX = c.maxX + padding;
    const minZ = c.minZ - padding;
    const maxZ = c.maxZ + padding;
    const maxY = c.height + padding;

    let tMin = 0;
    let tMax = bestT;

    const axes: Array<[number, number, number, number]> = [
      [anchorX, dx, minX, maxX],
      [anchorY, dy, 0, maxY],
      [anchorZ, dz, minZ, maxZ],
    ];

    let hit = true;
    for (let a = 0; a < 3; a++) {
      const [origin, dir, bMin, bMax] = axes[a];
      if (Math.abs(dir) < 1e-6) {
        if (origin < bMin || origin > bMax) {
          hit = false;
          break;
        }
      } else {
        let t1 = (bMin - origin) / dir;
        let t2 = (bMax - origin) / dir;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) {
          hit = false;
          break;
        }
      }
    }

    if (hit && tMin > 0.05 && tMin < bestT) {
      bestT = tMin;
    }
  }

  return {
    x: anchorX + dx * bestT,
    y: anchorY + dy * bestT,
    z: anchorZ + dz * bestT,
  };
}
