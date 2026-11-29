import * as THREE from 'three';
import { GAME_CONFIG, QUALITY_PRESETS, type DistrictId, type QualityLevel } from '../config/config';
import type { AssetManager } from '../assets/AssetManager';
import {
  buildingToCollider,
  chunkKey,
  generateBlockPlan,
  getActiveChunkCoords,
  getDistrictForBlock,
  worldToChunkCoords,
  type BuildingFootprint,
  type CityBlockPlan,
  type RectCollider,
} from './cityLayoutMath';

const MAX_CHUNKS = 49; // up to radius 3 (7x7)
const MAX_WALL_BOXES = 1800;
const MAX_GLASS_BOXES = 1600;
const MAX_TRIM_BOXES = 2200;
const MAX_GLOW_BOXES = 700;
const MAX_CROSSWALKS = MAX_CHUNKS * 32;
const MAX_LANE_DASHES = MAX_CHUNKS * 16;
const MAX_LAMPS = MAX_CHUNKS * 8;
const MAX_PALMS = MAX_CHUNKS * 12;
const MAX_FRONDS = MAX_PALMS * 8;

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export class CityWorld {
  public readonly root = new THREE.Group();
  private disposables: Array<{ dispose: () => void }> = [];
  private planCache = new Map<string, CityBlockPlan>();
  private activePlans: CityBlockPlan[] = [];
  private lastCenterKey = '';
  private lastQuality: QualityLevel | null = null;
  private isSoftwareGl = false;

  // Instanced batches covering active streamed city neighborhood
  private roadTiles!: THREE.InstancedMesh;
  private sidewalkTiles!: THREE.InstancedMesh;
  private parkLawns!: THREE.InstancedMesh;
  private crosswalks!: THREE.InstancedMesh;
  private laneDashes!: THREE.InstancedMesh;

  private wallBoxes!: THREE.InstancedMesh;
  private glassBoxes!: THREE.InstancedMesh;
  private trimBoxes!: THREE.InstancedMesh;
  private glowBoxes!: THREE.InstancedMesh;

  private lampPoles!: THREE.InstancedMesh;
  private lampArms!: THREE.InstancedMesh;
  private lampBulbs!: THREE.InstancedMesh;

  private palmTrunks!: THREE.InstancedMesh;
  private palmShafts!: THREE.InstancedMesh;
  private palmFronds!: THREE.InstancedMesh;

  private shadowCastingMeshes: THREE.InstancedMesh[] = [];
  private distantSkyline!: THREE.InstancedMesh;

  public async build(assetManager: AssetManager, isSoftwareGl = false): Promise<void> {
    this.root.name = 'SolisCoastOpenWorld';
    this.isSoftwareGl = isSoftwareGl;

    const [asphaltSet, concreteSet] = await Promise.all([
      assetManager.loadPbrTextureSet('road_asphalt_albedo', 'asphalt', 6, 6),
      assetManager.loadPbrTextureSet('sidewalk_concrete_albedo', 'concrete', 14, 14),
    ]);
    await assetManager.loadModel('palm_royal', () => new THREE.Group());
    const stuccoBump = assetManager.getStuccoBumpTexture();

    this.buildMacroHorizon(isSoftwareGl);
    this.buildDistantSkylineSilhouette(stuccoBump);
    this.allocateStreamingBatches(asphaltSet, concreteSet, stuccoBump, isSoftwareGl);

    // Initial stream around player spawn
    const spawn = GAME_CONFIG.player.spawnPosition;
    this.updateStreaming(spawn.x, spawn.z, GAME_CONFIG.rendering.defaultQuality, true);
  }

  private buildMacroHorizon(isSoftwareGl: boolean): void {
    // Extended land mass west of oceanCoastlineX so world never ends in an empty void
    const landMat = new THREE.MeshStandardMaterial({
      color: 0xcab999,
      roughness: 0.94,
      metalness: 0.0,
    });
    const landGeo = new THREE.PlaneGeometry(2400, 2800);
    const land = new THREE.Mesh(landGeo, landMat);
    land.rotation.x = -Math.PI / 2;
    land.position.set(GAME_CONFIG.world.oceanCoastlineX - 1200, -0.1, 0);
    land.receiveShadow = true;
    this.root.add(land);

    // Atlantic Ocean east of coastline
    const oceanMat = isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0x106480,
          roughness: 0.2,
          metalness: 0.16,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0x0f5e78,
          roughness: 0.16,
          metalness: 0.12,
          clearcoat: 0.85,
          clearcoatRoughness: 0.12,
        });
    const oceanGeo = new THREE.PlaneGeometry(1800, 2800);
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(GAME_CONFIG.world.oceanCoastlineX + 900, -0.48, 0);
    this.root.add(ocean);

    // Continuous coastal seawall & boardwalk strip along x = 540
    const seawallMat = new THREE.MeshStandardMaterial({ color: 0xb6afa3, roughness: 0.86, metalness: 0.04 });
    const seawallGeo = new THREE.BoxGeometry(2.4, 1.0, GAME_CONFIG.world.cityHalfExtentMeters * 2);
    const seawall = new THREE.Mesh(seawallGeo, seawallMat);
    seawall.position.set(GAME_CONFIG.world.oceanCoastlineX - 0.5, 0.25, 0);
    seawall.receiveShadow = true;
    this.root.add(seawall);

    this.disposables.push(landMat, landGeo, oceanMat, oceanGeo, seawallMat, seawallGeo);
  }

  private buildDistantSkylineSilhouette(bumpMap: THREE.Texture): void {
    // Low-poly outer-ring skyscraper silhouettes across the 2.16km metropolitan basin
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      bumpMap,
      bumpScale: 0.015,
      roughness: 0.72,
      metalness: 0.18,
    });

    const slots: Array<{ x: number; z: number; w: number; h: number; d: number; color: number }> = [];
    const maxIdx = Math.floor(GAME_CONFIG.world.cityHalfExtentMeters / GAME_CONFIG.world.blockSizeMeters);

    for (let cz = -maxIdx; cz <= maxIdx; cz++) {
      for (let cx = -maxIdx; cx <= maxIdx; cx++) {
        // Place outer horizon towers outside the immediate center so avenues always terminate in skyline
        if (Math.abs(cx) < 3 && Math.abs(cz) < 3) continue;
        const plan = this.getOrCreatePlan(cx, cz);
        if (plan.isWater || plan.buildings.length === 0) continue;
        const hero = plan.buildings[0];
        if (hero.height < 14 && (Math.abs(cx) + Math.abs(cz)) % 2 !== 0) continue;
        slots.push({
          x: hero.centerX,
          z: hero.centerZ,
          w: hero.width,
          h: hero.height,
          d: hero.depth,
          color: hero.wallColor,
        });
      }
    }

    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, slots.length));
    mesh.count = slots.length;
    slots.forEach((s, i) => {
      _dummy.position.set(s.x, s.h * 0.5, s.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(s.w, s.h, s.d);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
      _color.setHex(s.color).multiplyScalar(0.88);
      mesh.setColorAt(i, _color);
    });
    mesh.computeBoundingSphere();
    this.distantSkyline = mesh;
    this.root.add(mesh);
    this.disposables.push(geo, mat);
  }

  private createInstancedMesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    maxCount: number,
    options?: { castShadow?: boolean; receiveShadow?: boolean; withColor?: boolean },
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, maxCount);
    mesh.castShadow = Boolean(options?.castShadow);
    mesh.receiveShadow = Boolean(options?.receiveShadow);
    mesh.frustumCulled = false; // Bounds cover streamed neighborhood
    if (options?.withColor) {
      _color.setHex(0xffffff);
      mesh.setColorAt(0, _color);
    }
    mesh.count = 0;
    this.root.add(mesh);
    return mesh;
  }

  private allocateStreamingBatches(
    asphaltSet: { map: THREE.Texture; roughnessMap: THREE.Texture; bumpMap: THREE.Texture },
    concreteSet: { map: THREE.Texture; roughnessMap: THREE.Texture; bumpMap: THREE.Texture },
    stuccoBump: THREE.Texture,
    isSoftwareGl: boolean,
  ): void {
    const blockSize = GAME_CONFIG.world.blockSizeMeters;
    const islandSize = blockSize - GAME_CONFIG.world.roadWidthMeters; // 102m

    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: asphaltSet.map,
      roughnessMap: asphaltSet.roughnessMap,
      bumpMap: asphaltSet.bumpMap,
      bumpScale: 0.025,
      roughness: 0.88,
      metalness: 0.04,
    });
    const roadGeo = new THREE.PlaneGeometry(blockSize, blockSize);
    roadGeo.rotateX(-Math.PI / 2);
    this.roadTiles = this.createInstancedMesh(roadGeo, asphaltMat, MAX_CHUNKS, { receiveShadow: true });

    const sidewalkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: concreteSet.map,
      roughnessMap: concreteSet.roughnessMap,
      bumpMap: concreteSet.bumpMap,
      bumpScale: 0.02,
      roughness: 0.85,
      metalness: 0.02,
    });
    const sidewalkGeo = new THREE.BoxGeometry(islandSize, 0.16, islandSize);
    this.sidewalkTiles = this.createInstancedMesh(sidewalkGeo, sidewalkMat, MAX_CHUNKS, {
      receiveShadow: true,
      withColor: true,
    });

    const parkMat = new THREE.MeshStandardMaterial({
      color: 0x457541,
      roughness: 0.9,
      metalness: 0.0,
    });
    const parkGeo = new THREE.BoxGeometry(islandSize - 9, 0.06, islandSize - 9);
    this.parkLawns = this.createInstancedMesh(parkGeo, parkMat, MAX_CHUNKS, {
      receiveShadow: true,
      withColor: true,
    });

    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xe6e8ec,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const stripeGeo = new THREE.PlaneGeometry(0.55, 2.8);
    stripeGeo.rotateX(-Math.PI / 2);
    this.crosswalks = this.createInstancedMesh(stripeGeo, stripeMat, MAX_CROSSWALKS);

    const dashMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const dashGeo = new THREE.PlaneGeometry(0.28, 3.2);
    dashGeo.rotateX(-Math.PI / 2);
    this.laneDashes = this.createInstancedMesh(dashGeo, dashMat, MAX_LANE_DASHES);

    // Architectural building batches
    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      bumpMap: stuccoBump,
      bumpScale: 0.022,
      roughness: 0.82,
      metalness: 0.05,
    });
    const glassMat = isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.16,
          metalness: 0.28,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          roughness: 0.09,
          metalness: 0.22,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
          envMapIntensity: 1.35,
        });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.36,
      metalness: 0.72,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffb35c,
      emissiveIntensity: 0.5,
      roughness: 0.28,
    });

    this.wallBoxes = this.createInstancedMesh(unitBoxGeo, wallMat, MAX_WALL_BOXES, {
      castShadow: true,
      receiveShadow: true,
      withColor: true,
    });
    this.glassBoxes = this.createInstancedMesh(unitBoxGeo, glassMat, MAX_GLASS_BOXES, {
      withColor: true,
    });
    this.trimBoxes = this.createInstancedMesh(unitBoxGeo, trimMat, MAX_TRIM_BOXES, {
      castShadow: true,
      withColor: true,
    });
    this.glowBoxes = this.createInstancedMesh(unitBoxGeo, glowMat, MAX_GLOW_BOXES, {
      withColor: true,
    });

    // Streetlights
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.34, metalness: 0.84 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff3db,
      emissive: 0xffc67c,
      emissiveIntensity: 0.9,
      roughness: 0.22,
    });
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 5.4, 8);
    const armGeo = new THREE.BoxGeometry(1.3, 0.1, 0.1);
    const bulbGeo = new THREE.BoxGeometry(0.45, 0.12, 0.24);
    this.lampPoles = this.createInstancedMesh(poleGeo, poleMat, MAX_LAMPS, { castShadow: true });
    this.lampArms = this.createInstancedMesh(armGeo, poleMat, MAX_LAMPS);
    this.lampBulbs = this.createInstancedMesh(bulbGeo, bulbMat, MAX_LAMPS);

    // Royal Palms
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x766454, roughness: 0.9 });
    const shaftMat = new THREE.MeshStandardMaterial({ color: 0x3b6a35, roughness: 0.65 });
    const frondMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.25, 5.8, 8);
    const shaftGeo = new THREE.CylinderGeometry(0.16, 0.14, 0.95, 8);
    const frondGeo = this.createPalmFrondGeometry();

    this.palmTrunks = this.createInstancedMesh(trunkGeo, trunkMat, MAX_PALMS, { castShadow: true });
    this.palmShafts = this.createInstancedMesh(shaftGeo, shaftMat, MAX_PALMS);
    this.palmFronds = this.createInstancedMesh(frondGeo, frondMat, MAX_FRONDS, {
      castShadow: true,
      withColor: true,
    });

    this.shadowCastingMeshes.push(this.wallBoxes, this.trimBoxes, this.lampPoles, this.palmTrunks, this.palmFronds);

    this.disposables.push(
      asphaltMat,
      roadGeo,
      sidewalkMat,
      sidewalkGeo,
      parkMat,
      parkGeo,
      stripeMat,
      stripeGeo,
      dashMat,
      dashGeo,
      unitBoxGeo,
      wallMat,
      glassMat,
      trimMat,
      glowMat,
      poleMat,
      bulbMat,
      poleGeo,
      armGeo,
      bulbGeo,
      trunkMat,
      shaftMat,
      frondMat,
      trunkGeo,
      shaftGeo,
      frondGeo,
    );
  }

  private createPalmFrondGeometry(): THREE.BufferGeometry {
    const geo = new THREE.PlaneGeometry(0.58, 2.8, 2, 6);
    geo.translate(0, 1.4, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = y / 2.8;
      const taper = Math.sin(Math.min(1, t * 0.95) * Math.PI) * 1.15 + 0.12;
      pos.setX(i, x * taper);
      const archZ = Math.pow(t, 1.75) * 1.15;
      const archY = Math.sin(t * Math.PI * 0.65) * 1.65 - Math.pow(t, 2.2) * 0.9;
      pos.setY(i, archY);
      pos.setZ(i, archZ);
    }
    geo.computeVertexNormals();
    return geo;
  }

  private getOrCreatePlan(cx: number, cz: number): CityBlockPlan {
    const key = chunkKey(cx, cz);
    let plan = this.planCache.get(key);
    if (!plan) {
      plan = generateBlockPlan(cx, cz);
      this.planCache.set(key, plan);
    }
    return plan;
  }

  public updateStreaming(playerX: number, playerZ: number, quality: QualityLevel, force = false): number {
    const { cx, cz } = worldToChunkCoords(playerX, playerZ);
    const centerKey = chunkKey(cx, cz);
    if (!force && centerKey === this.lastCenterKey && quality === this.lastQuality) {
      return this.activePlans.length;
    }

    this.lastCenterKey = centerKey;
    this.lastQuality = quality;
    const baseRadius = QUALITY_PRESETS[quality].chunkStreamRadius;
    const radius = this.isSoftwareGl ? Math.min(2, baseRadius) : baseRadius;
    const coords = getActiveChunkCoords(playerX, playerZ, radius);

    this.activePlans = coords.map((c) => this.getOrCreatePlan(c.cx, c.cz));
    this.rebuildActiveBatches();
    return this.activePlans.length;
  }

  private setBoxInstance(
    mesh: THREE.InstancedMesh,
    index: number,
    maxCount: number,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    hex: number,
  ): number {
    if (index >= maxCount) return index;
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(sx, sy, sz);
    _dummy.updateMatrix();
    mesh.setMatrixAt(index, _dummy.matrix);
    _color.setHex(hex);
    mesh.setColorAt(index, _color);
    return index + 1;
  }

  private rebuildActiveBatches(): void {
    const blockSize = GAME_CONFIG.world.blockSizeMeters;
    const halfBlock = blockSize * 0.5;
    const islandEdge = 51; // 60 - 9m half-road

    let roadCount = 0;
    let sidewalkCount = 0;
    let parkCount = 0;
    let cwCount = 0;
    let dashCount = 0;
    let wallCount = 0;
    let glassCount = 0;
    let trimCount = 0;
    let glowCount = 0;
    let lampCount = 0;
    let palmCount = 0;
    let frondCount = 0;

    for (const plan of this.activePlans) {
      if (plan.isWater) {
        // Wooden harbor piers extending into bay east of seawall
        if (plan.cx === 5 && Math.abs(plan.cz) <= 4 && Math.abs(plan.cz) % 2 === 0) {
          wallCount = this.setBoxInstance(
            this.wallBoxes,
            wallCount,
            MAX_WALL_BOXES,
            plan.centerX - 36,
            0.25,
            plan.centerZ,
            46,
            0.35,
            10,
            0x8f7458,
          );
          trimCount = this.setBoxInstance(
            this.trimBoxes,
            trimCount,
            MAX_TRIM_BOXES,
            plan.centerX - 18,
            0.7,
            plan.centerZ - 4.5,
            0.6,
            1.4,
            0.6,
            0x363b42,
          );
          trimCount = this.setBoxInstance(
            this.trimBoxes,
            trimCount,
            MAX_TRIM_BOXES,
            plan.centerX - 18,
            0.7,
            plan.centerZ + 4.5,
            0.6,
            1.4,
            0.6,
            0x363b42,
          );
        }
        continue;
      }

      // 1. Road ground tile
      if (roadCount < MAX_CHUNKS) {
        _dummy.position.set(plan.centerX, 0, plan.centerZ);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.roadTiles.setMatrixAt(roadCount++, _dummy.matrix);
      }

      // 2. Raised sidewalk / block island
      if (sidewalkCount < MAX_CHUNKS) {
        _dummy.position.set(plan.centerX, 0.04, plan.centerZ);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.sidewalkTiles.setMatrixAt(sidewalkCount, _dummy.matrix);
        _color.setHex(plan.isPlaza ? 0xd9d2c7 : 0xffffff);
        this.sidewalkTiles.setColorAt(sidewalkCount, _color);
        sidewalkCount++;
      }

      // 3. Park green lawn
      if (plan.isPark && parkCount < MAX_CHUNKS) {
        _dummy.position.set(plan.centerX, plan.isPlaza ? 0.1 : 0.12, plan.centerZ);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(plan.isPlaza ? 0.48 : 1, 1, plan.isPlaza ? 0.42 : 1);
        if (plan.isPlaza) {
          _dummy.position.set(plan.centerX, 0.12, plan.centerZ + 22);
        }
        _dummy.updateMatrix();
        this.parkLawns.setMatrixAt(parkCount, _dummy.matrix);
        _color.setHex(plan.district === 'downtown' ? 0x4f7f48 : 0x568a4c);
        this.parkLawns.setColorAt(parkCount, _color);
        parkCount++;
      }

      // 4. Crosswalk stripes at north & west avenues
      for (let s = 0; s < 8 && cwCount < MAX_CROSSWALKS; s++) {
        const offset = -3.8 + s * 1.08;
        _dummy.position.set(plan.centerX + offset, 0.02, plan.centerZ - islandEdge - 1.8);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.crosswalks.setMatrixAt(cwCount++, _dummy.matrix);
      }
      for (let s = 0; s < 8 && cwCount < MAX_CROSSWALKS; s++) {
        const offset = -3.8 + s * 1.08;
        _dummy.position.set(plan.centerX - islandEdge - 1.8, 0.02, plan.centerZ + offset);
        _dummy.rotation.set(0, Math.PI / 2, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.crosswalks.setMatrixAt(cwCount++, _dummy.matrix);
      }

      // 5. Road center dashes along block perimeter
      for (let d = -40; d <= 40; d += 13) {
        if (dashCount < MAX_LANE_DASHES) {
          _dummy.position.set(plan.centerX - halfBlock, 0.02, plan.centerZ + d);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.laneDashes.setMatrixAt(dashCount++, _dummy.matrix);
        }
        if (dashCount < MAX_LANE_DASHES) {
          _dummy.position.set(plan.centerX + d, 0.02, plan.centerZ - halfBlock);
          _dummy.rotation.set(0, Math.PI / 2, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.laneDashes.setMatrixAt(dashCount++, _dummy.matrix);
        }
      }

      // 6. Architectural buildings
      for (const b of plan.buildings) {
        const counts = this.emitBuildingParts(b, wallCount, glassCount, trimCount, glowCount);
        wallCount = counts.wallCount;
        glassCount = counts.glassCount;
        trimCount = counts.trimCount;
        glowCount = counts.glowCount;
      }

      // 7. Streetlights on block corners
      const lampOffsets: Array<[number, number, number]> = [
        [-islandEdge + 1.1, -28, 1],
        [-islandEdge + 1.1, 28, 1],
        [islandEdge - 1.1, -28, -1],
        [islandEdge - 1.1, 28, -1],
      ];
      for (const [ox, oz, dir] of lampOffsets) {
        if (lampCount >= MAX_LAMPS) break;
        const lx = plan.centerX + ox;
        const lz = plan.centerZ + oz;
        _dummy.position.set(lx, 2.75, lz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.lampPoles.setMatrixAt(lampCount, _dummy.matrix);

        _dummy.position.set(lx - dir * 0.6, 5.4, lz);
        _dummy.updateMatrix();
        this.lampArms.setMatrixAt(lampCount, _dummy.matrix);

        _dummy.position.set(lx - dir * 1.15, 5.32, lz);
        _dummy.updateMatrix();
        this.lampBulbs.setMatrixAt(lampCount, _dummy.matrix);
        lampCount++;
      }

      // 8. Royal Palms on parks, plaza flanks, and main avenues (never blocking central spawn sightline)
      const palmSlots: Array<[number, number, number]> = plan.isPlaza
        ? [
            [-14, 14, 1.02],
            [14, 14, 0.98],
            [-26, 28, 1.06],
            [26, 28, 0.96],
            [-42, -44, 0.98],
            [42, -44, 1.02],
          ]
        : plan.isPark
          ? [
              [-28, 16, 1.0],
              [28, 16, 0.94],
              [-16, 36, 1.06],
              [16, 36, 0.98],
              [-22, -26, 1.04],
            ]
          : [
              [-islandEdge + 2.4, -44, 0.95],
              [islandEdge - 2.4, 44, 1.02],
            ];
      for (const [pxOff, pzOff, scale] of palmSlots) {
        if (palmCount >= MAX_PALMS) break;
        // Skip palm placement if inside central spawn corridor
        const wx = plan.centerX + pxOff;
        const wz = plan.centerZ + pzOff;
        if (Math.hypot(wx, wz) < 5) continue;

        const topY = 5.8 * scale;
        _dummy.position.set(wx, topY * 0.5, wz);
        _dummy.rotation.set(0, palmCount * 0.85, 0);
        _dummy.scale.set(scale, scale, scale);
        _dummy.updateMatrix();
        this.palmTrunks.setMatrixAt(palmCount, _dummy.matrix);

        _dummy.position.set(wx, topY + 0.35 * scale, wz);
        _dummy.updateMatrix();
        this.palmShafts.setMatrixAt(palmCount, _dummy.matrix);

        const crownY = topY + 0.72 * scale;
        for (let f = 0; f < 8 && frondCount < MAX_FRONDS; f++) {
          const tier = f < 4 ? 0 : 1;
          const yaw = (f / 4) * Math.PI * 2 + tier * 0.65 + palmCount * 0.7;
          const pitch = tier === 0 ? 0.14 : 0.5;
          _dummy.position.set(wx, crownY, wz);
          _dummy.rotation.set(pitch, yaw, 0, 'YXZ');
          const fScale = scale * (tier === 0 ? 0.95 : 1.12);
          _dummy.scale.set(fScale, fScale, fScale);
          _dummy.updateMatrix();
          this.palmFronds.setMatrixAt(frondCount, _dummy.matrix);
          _color.setHSL(0.3 + (f % 3) * 0.02, 0.42, 0.3 + tier * 0.05);
          this.palmFronds.setColorAt(frondCount, _color);
          frondCount++;
        }
        palmCount++;
      }
    }

    const meshesToUpdate: Array<[THREE.InstancedMesh, number, boolean]> = [
      [this.roadTiles, roadCount, false],
      [this.sidewalkTiles, sidewalkCount, true],
      [this.parkLawns, parkCount, true],
      [this.crosswalks, cwCount, false],
      [this.laneDashes, dashCount, false],
      [this.wallBoxes, wallCount, true],
      [this.glassBoxes, glassCount, true],
      [this.trimBoxes, trimCount, true],
      [this.glowBoxes, glowCount, true],
      [this.lampPoles, lampCount, false],
      [this.lampArms, lampCount, false],
      [this.lampBulbs, lampCount, false],
      [this.palmTrunks, palmCount, false],
      [this.palmShafts, palmCount, false],
      [this.palmFronds, frondCount, true],
    ];

    for (const [mesh, count, hasColor] of meshesToUpdate) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (hasColor && mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private emitBuildingParts(
    b: BuildingFootprint,
    wallCount: number,
    glassCount: number,
    trimCount: number,
    glowCount: number,
  ): { wallCount: number; glassCount: number; trimCount: number; glowCount: number } {
    // 1. Ground plinth
    trimCount = this.setBoxInstance(
      this.trimBoxes,
      trimCount,
      MAX_TRIM_BOXES,
      b.centerX,
      0.42,
      b.centerZ,
      b.width + 0.4,
      0.68,
      b.depth + 0.4,
      0x2f353d,
    );

    // 2. Primary building hull
    wallCount = this.setBoxInstance(
      this.wallBoxes,
      wallCount,
      MAX_WALL_BOXES,
      b.centerX,
      b.height * 0.5 + 0.12,
      b.centerZ,
      b.width,
      b.height,
      b.depth,
      b.wallColor,
    );

    // 3. Rooftop cornice cap
    trimCount = this.setBoxInstance(
      this.trimBoxes,
      trimCount,
      MAX_TRIM_BOXES,
      b.centerX,
      b.height + 0.36,
      b.centerZ,
      b.width + 0.55,
      0.52,
      b.depth + 0.55,
      0x262b33,
    );

    // 4. Multi-story glazed window bands & architectural mullions
    if (b.category === 'skyscraper' || b.category === 'office') {
      const bandCount = Math.min(8, Math.max(3, Math.floor((b.height - 5) / 5.2)));
      const bandSpacing = (b.height - 5.5) / bandCount;
      for (let i = 0; i < bandCount; i++) {
        const yBand = 5.5 + (i + 0.5) * bandSpacing;
        const bandH = Math.min(2.9, bandSpacing * 0.64);
        glassCount = this.setBoxInstance(
          this.glassBoxes,
          glassCount,
          MAX_GLASS_BOXES,
          b.centerX,
          yBand,
          b.centerZ,
          b.width + 0.16,
          bandH,
          b.depth * 0.82,
          b.glassColor,
        );
        glassCount = this.setBoxInstance(
          this.glassBoxes,
          glassCount,
          MAX_GLASS_BOXES,
          b.centerX,
          yBand,
          b.centerZ,
          b.width * 0.82,
          bandH,
          b.depth + 0.16,
          b.glassColor,
        );
      }

      // Vertical architectural mullions framing window bays
      for (const offsetRatio of [-0.24, 0, 0.24]) {
        trimCount = this.setBoxInstance(
          this.trimBoxes,
          trimCount,
          MAX_TRIM_BOXES,
          b.centerX + b.width * offsetRatio,
          b.height * 0.54 + 0.12,
          b.centerZ,
          0.42,
          b.height * 0.82,
          b.depth + 0.28,
          0x2a313b,
        );
        trimCount = this.setBoxInstance(
          this.trimBoxes,
          trimCount,
          MAX_TRIM_BOXES,
          b.centerX,
          b.height * 0.54 + 0.12,
          b.centerZ + b.depth * offsetRatio,
          b.width + 0.28,
          b.height * 0.82,
          0.42,
          0x2a313b,
        );
      }

      // Ground-floor lobby glass & entry portal
      glassCount = this.setBoxInstance(
        this.glassBoxes,
        glassCount,
        MAX_GLASS_BOXES,
        b.centerX,
        2.1,
        b.centerZ,
        b.width * 0.44,
        3.2,
        b.depth + 0.22,
        0x163245,
      );
      glassCount = this.setBoxInstance(
        this.glassBoxes,
        glassCount,
        MAX_GLASS_BOXES,
        b.centerX,
        2.1,
        b.centerZ,
        b.width + 0.22,
        3.2,
        b.depth * 0.44,
        0x163245,
      );
    } else if (b.category === 'gas_station') {
      // Fueling canopy next to station shop
      trimCount = this.setBoxInstance(
        this.trimBoxes,
        trimCount,
        MAX_TRIM_BOXES,
        b.centerX,
        4.6,
        b.centerZ + b.depth * 0.25,
        b.width * 0.9,
        0.55,
        b.depth * 0.6,
        0xdfe5ec,
      );
      glowCount = this.setBoxInstance(
        this.glowBoxes,
        glowCount,
        MAX_GLOW_BOXES,
        b.centerX,
        4.6,
        b.centerZ + b.depth * 0.25,
        b.width * 0.92,
        0.18,
        b.depth * 0.62,
        b.accentColor,
      );
    } else {
      // Mid-rise horizontal window bands
      const floors = Math.min(4, Math.max(1, Math.floor(b.height / 4.2)));
      for (let f = 1; f <= floors; f++) {
        const yLevel = f * 3.8;
        if (yLevel > b.height - 1.5) break;
        glassCount = this.setBoxInstance(
          this.glassBoxes,
          glassCount,
          MAX_GLASS_BOXES,
          b.centerX,
          yLevel,
          b.centerZ,
          b.width + 0.14,
          1.45,
          b.depth * 0.84,
          b.glassColor,
        );
        glassCount = this.setBoxInstance(
          this.glassBoxes,
          glassCount,
          MAX_GLASS_BOXES,
          b.centerX,
          yLevel,
          b.centerZ,
          b.width * 0.84,
          1.45,
          b.depth + 0.14,
          b.glassColor,
        );
        if (b.hasBalconies && f % 2 === 1) {
          wallCount = this.setBoxInstance(
            this.wallBoxes,
            wallCount,
            MAX_WALL_BOXES,
            b.centerX,
            yLevel - 0.85,
            b.centerZ,
            b.width + 1.1,
            0.24,
            b.depth * 0.72,
            0xd8d3c9,
          );
        }
      }
    }

    // 5. Skyscraper setback & rooftop crown
    if (b.hasSetback) {
      const sbH = Math.max(5, b.height * 0.22);
      const sbY = b.height + sbH * 0.5 + 0.4;
      wallCount = this.setBoxInstance(
        this.wallBoxes,
        wallCount,
        MAX_WALL_BOXES,
        b.centerX,
        sbY,
        b.centerZ,
        b.width * 0.62,
        sbH,
        b.depth * 0.62,
        b.wallColor,
      );
      glassCount = this.setBoxInstance(
        this.glassBoxes,
        glassCount,
        MAX_GLASS_BOXES,
        b.centerX,
        sbY,
        b.centerZ,
        b.width * 0.64,
        sbH * 0.72,
        b.depth * 0.52,
        b.glassColor,
      );
      trimCount = this.setBoxInstance(
        this.trimBoxes,
        trimCount,
        MAX_TRIM_BOXES,
        b.centerX,
        b.height + sbH + 2.4,
        b.centerZ,
        0.55,
        4.2,
        0.55,
        0x363d47,
      );
      if (b.height > 40) {
        glowCount = this.setBoxInstance(
          this.glowBoxes,
          glowCount,
          MAX_GLOW_BOXES,
          b.centerX,
          b.height + sbH + 4.7,
          b.centerZ,
          0.9,
          0.6,
          0.9,
          b.accentColor,
        );
      }
    } else {
      // Rooftop HVAC block
      trimCount = this.setBoxInstance(
        this.trimBoxes,
        trimCount,
        MAX_TRIM_BOXES,
        b.centerX - b.width * 0.14,
        b.height + 1.15,
        b.centerZ - b.depth * 0.12,
        Math.min(4.2, b.width * 0.28),
        1.1,
        Math.min(4.8, b.depth * 0.28),
        0x4c545f,
      );
    }

    // 6. Civic landmarks (Hospital red cross / Police precinct stripe / Shop awning)
    if (b.category === 'hospital') {
      glowCount = this.setBoxInstance(
        this.glowBoxes,
        glowCount,
        MAX_GLOW_BOXES,
        b.centerX + b.width * 0.5 + 0.18,
        b.height * 0.68,
        b.centerZ,
        0.25,
        4.4,
        1.3,
        0xef4444,
      );
      glowCount = this.setBoxInstance(
        this.glowBoxes,
        glowCount,
        MAX_GLOW_BOXES,
        b.centerX + b.width * 0.5 + 0.18,
        b.height * 0.68,
        b.centerZ,
        0.25,
        1.3,
        4.4,
        0xef4444,
      );
    } else if (b.category === 'police') {
      glowCount = this.setBoxInstance(
        this.glowBoxes,
        glowCount,
        MAX_GLOW_BOXES,
        b.centerX,
        b.height - 1.2,
        b.centerZ,
        b.width + 0.28,
        0.55,
        b.depth + 0.28,
        0x3b82f6,
      );
    }

    if (b.hasAwning && b.category !== 'gas_station') {
      trimCount = this.setBoxInstance(
        this.trimBoxes,
        trimCount,
        MAX_TRIM_BOXES,
        b.centerX,
        3.55,
        b.centerZ,
        b.width + 2.2,
        0.24,
        b.depth + 2.2,
        0x252a30,
      );
      glowCount = this.setBoxInstance(
        this.glowBoxes,
        glowCount,
        MAX_GLOW_BOXES,
        b.centerX,
        3.35,
        b.centerZ,
        b.width + 1.8,
        0.16,
        b.depth + 1.8,
        b.accentColor,
      );
    }

    return { wallCount, glassCount, trimCount, glowCount };
  }

  public getNearbyColliders(x: number, z: number): RectCollider[] {
    const { cx, cz } = worldToChunkCoords(x, z);
    const colliders: RectCollider[] = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const plan = this.getOrCreatePlan(cx + dx, cz + dz);
        for (const b of plan.buildings) {
          colliders.push(buildingToCollider(b));
        }
      }
    }
    return colliders;
  }

  public getFloorHeightAt(x: number, z: number): number {
    const blockSize = GAME_CONFIG.world.blockSizeMeters;
    const { cx, cz } = worldToChunkCoords(x, z);
    const localX = Math.abs(x - cx * blockSize);
    const localZ = Math.abs(z - cz * blockSize);
    const islandEdge = blockSize * 0.5 - GAME_CONFIG.world.roadWidthMeters * 0.5;
    return localX <= islandEdge && localZ <= islandEdge ? 0.12 : 0.0;
  }

  public getDistrictAt(x: number, z: number): DistrictId {
    const { cx, cz } = worldToChunkCoords(x, z);
    return getDistrictForBlock(cx, cz);
  }

  public getActiveChunkCount(): number {
    return this.activePlans.length;
  }

  public applyQuality(quality: QualityLevel, isSoftwareGl: boolean): void {
    this.isSoftwareGl = isSoftwareGl;
    const preset = QUALITY_PRESETS[quality];
    const allowShadows = !isSoftwareGl && preset.shadowsEnabled;
    for (const mesh of this.shadowCastingMeshes) {
      mesh.castShadow = allowShadows;
    }
    this.distantSkyline.visible = quality !== 'low' || !isSoftwareGl;
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
    this.planCache.clear();
    this.activePlans = [];
    this.shadowCastingMeshes = [];
  }
}
