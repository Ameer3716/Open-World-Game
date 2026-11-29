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
import {
  createBalconyModuleGeometry,
  createCatenaryCableGeometry,
  createChamferedBuildingGeometry,
  createFoliageCrownGeometry,
  createHippedRoofGeometry,
  createHvacUnitGeometry,
  createParkBenchGeometry,
  createPerimeterCurbGeometry,
  createTrafficSignalMastGeometry,
  createWarehouseBarrelRoofGeometry,
  createWindowBayFrameGeometry,
} from './CityGeometryKit';

const MAX_CHUNKS = 49; // up to radius 3 (7x7)
const MAX_WALL_BOXES = 1200;
const MAX_BRICK_BOXES = 700;
const MAX_METAL_BOXES = 400;
const MAX_CURTAIN_TOWERS = 350;
const MAX_GLASS_BOXES = 1200;
const MAX_WINDOW_FRAMES = 1800;
const MAX_BALCONIES = 500;
const MAX_ROOFS = 300;
const MAX_TRIM_BOXES = 2000;
const MAX_HVAC_UNITS = 350;
const MAX_GLOW_BOXES = 700;
const MAX_SIGNBOARDS = 300;

const MAX_CROSSWALKS = MAX_CHUNKS * 28;
const MAX_STOP_BARS = MAX_CHUNKS * 4;
const MAX_CENTER_LINES = MAX_CHUNKS * 4;
const MAX_LANE_DASHES = MAX_CHUNKS * 24;
const MAX_MANHOLES = MAX_CHUNKS * 4;

const MAX_LAMPS = MAX_CHUNKS * 8;
const MAX_SIGNALS = MAX_CHUNKS * 2;
const MAX_UTILITY_POLES = MAX_CHUNKS * 6;
const MAX_BENCHES = MAX_CHUNKS * 4;

const MAX_PALMS = MAX_CHUNKS * 10;
const MAX_FRONDS = MAX_PALMS * 10;
const MAX_TREES = MAX_CHUNKS * 6;
const MAX_SHRUBS = MAX_CHUNKS * 12;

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

  // Weather/night material handles
  private asphaltMat!: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;
  private sidewalkMat!: THREE.MeshStandardMaterial;
  private oceanMat!: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;
  private curtainMat!: THREE.MeshStandardMaterial;
  private glowMat!: THREE.MeshStandardMaterial;
  private bulbMat!: THREE.MeshStandardMaterial;
  private signMat!: THREE.MeshStandardMaterial;

  // Ground, Roads & Infrastructure
  private roadTiles!: THREE.InstancedMesh;
  private sidewalkTiles!: THREE.InstancedMesh;
  private curbBorders!: THREE.InstancedMesh;
  private parkLawns!: THREE.InstancedMesh;
  private crosswalks!: THREE.InstancedMesh;
  private stopBars!: THREE.InstancedMesh;
  private centerYellowLines!: THREE.InstancedMesh;
  private laneDashes!: THREE.InstancedMesh;
  private manholes!: THREE.InstancedMesh;

  // Architectural Batches
  private wallBoxes!: THREE.InstancedMesh;
  private brickBoxes!: THREE.InstancedMesh;
  private metalBoxes!: THREE.InstancedMesh;
  private curtainTowers!: THREE.InstancedMesh;
  private glassBoxes!: THREE.InstancedMesh;
  private windowFrames!: THREE.InstancedMesh;
  private balconies!: THREE.InstancedMesh;
  private hippedRoofs!: THREE.InstancedMesh;
  private barrelRoofs!: THREE.InstancedMesh;
  private trimBoxes!: THREE.InstancedMesh;
  private hvacUnits!: THREE.InstancedMesh;
  private glowBoxes!: THREE.InstancedMesh;
  private signBoards!: THREE.InstancedMesh;

  // Street Props & Vegetation
  private lampPoles!: THREE.InstancedMesh;
  private lampArms!: THREE.InstancedMesh;
  private lampBulbs!: THREE.InstancedMesh;
  private trafficSignals!: THREE.InstancedMesh;
  private utilityPoles!: THREE.InstancedMesh;
  private powerCables!: THREE.InstancedMesh;
  private benches!: THREE.InstancedMesh;

  private palmTrunks!: THREE.InstancedMesh;
  private palmShafts!: THREE.InstancedMesh;
  private palmFronds!: THREE.InstancedMesh;
  private treeTrunks!: THREE.InstancedMesh;
  private treeCanopies!: THREE.InstancedMesh;
  private shrubs!: THREE.InstancedMesh;

  private shadowCastingMeshes: THREE.InstancedMesh[] = [];
  private distantSkyline!: THREE.InstancedMesh;

  public async build(assetManager: AssetManager, isSoftwareGl = false): Promise<void> {
    this.root.name = 'SolisCoastOpenWorld';
    this.isSoftwareGl = isSoftwareGl;

    const [asphaltSet, concreteSet, grassSet, brickSet, curtainSet, metalSet] = await Promise.all([
      assetManager.loadPbrTextureSet('road_asphalt_albedo', 'asphalt', 4, 4),
      assetManager.loadPbrTextureSet('sidewalk_concrete_albedo', 'concrete', 14, 14),
      assetManager.loadPbrTextureSet('park_grass_albedo', 'grass', 6, 6),
      assetManager.loadPbrTextureSet('building_brick_albedo', 'brick', 3, 3),
      assetManager.loadPbrTextureSet('curtain_glass_albedo', 'curtain_glass', 2, 4),
      assetManager.loadPbrTextureSet('industrial_metal_albedo', 'metal', 4, 2),
    ]);

    // Probe optional prop GLBs once via AssetManager (cached missing paths after first call)
    await Promise.all([
      assetManager.loadModel('palm_royal', () => new THREE.Group()),
      assetManager.loadModel('broadleaf_tree', () => new THREE.Group()),
      assetManager.loadModel('street_bush', () => new THREE.Group()),
      assetManager.loadModel('building_tower_hero', () => new THREE.Group()),
    ]);

    const stuccoBump = assetManager.getStuccoBumpTexture();
    const foliageTex = assetManager.getFoliageClusterTexture();
    const signageTex = assetManager.getCitySignageTexture();
    const palmBarkNormal = assetManager.getPalmBarkNormalTexture();

    this.buildMacroHorizon(isSoftwareGl, concreteSet);
    this.buildDistantSkylineSilhouette(curtainSet);
    this.allocateStreamingBatches(
      { asphaltSet, concreteSet, grassSet, brickSet, curtainSet, metalSet },
      stuccoBump,
      foliageTex,
      signageTex,
      palmBarkNormal,
      isSoftwareGl,
    );

    const spawn = GAME_CONFIG.player.spawnPosition;
    this.updateStreaming(spawn.x, spawn.z, GAME_CONFIG.rendering.defaultQuality, true);
  }

  private buildMacroHorizon(
    isSoftwareGl: boolean,
    concreteSet: { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture },
  ): void {
    const landMat = new THREE.MeshStandardMaterial({
      color: 0xc2b294,
      roughness: 0.94,
      metalness: 0.0,
    });
    const landGeo = new THREE.PlaneGeometry(2400, 2800);
    const land = new THREE.Mesh(landGeo, landMat);
    land.rotation.x = -Math.PI / 2;
    land.position.set(GAME_CONFIG.world.oceanCoastlineX - 1200, -0.1, 0);
    land.receiveShadow = true;
    this.root.add(land);

    this.oceanMat = isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0x105b76,
          roughness: 0.16,
          metalness: 0.22,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0x0d546e,
          roughness: 0.12,
          metalness: 0.18,
          clearcoat: 0.9,
          clearcoatRoughness: 0.08,
        });
    const oceanGeo = new THREE.PlaneGeometry(1800, 2800);
    const ocean = new THREE.Mesh(oceanGeo, this.oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(GAME_CONFIG.world.oceanCoastlineX + 900, -0.48, 0);
    this.root.add(ocean);

    const seawallMat = new THREE.MeshStandardMaterial({
      color: 0xc2bab0,
      map: concreteSet.map,
      normalMap: concreteSet.normalMap,
      roughnessMap: concreteSet.roughnessMap,
      roughness: 0.84,
      metalness: 0.04,
    });
    const seawallGeo = new THREE.BoxGeometry(2.8, 1.1, GAME_CONFIG.world.cityHalfExtentMeters * 2);
    const seawall = new THREE.Mesh(seawallGeo, seawallMat);
    seawall.position.set(GAME_CONFIG.world.oceanCoastlineX - 0.5, 0.24, 0);
    seawall.receiveShadow = true;
    this.root.add(seawall);

    this.disposables.push(landMat, landGeo, this.oceanMat, oceanGeo, seawallMat, seawallGeo);
  }

  private buildDistantSkylineSilhouette(curtainSet: {
    map: THREE.Texture;
    normalMap: THREE.Texture;
    roughnessMap: THREE.Texture;
  }): void {
    const geo = createChamferedBuildingGeometry(0.08);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: curtainSet.map,
      normalMap: curtainSet.normalMap,
      roughnessMap: curtainSet.roughnessMap,
      roughness: 0.45,
      metalness: 0.3,
    });

    const slots: Array<{ x: number; z: number; w: number; h: number; d: number; color: number }> = [];
    const maxIdx = Math.floor(GAME_CONFIG.world.cityHalfExtentMeters / GAME_CONFIG.world.blockSizeMeters);

    for (let cz = -maxIdx; cz <= maxIdx; cz++) {
      for (let cx = -maxIdx; cx <= maxIdx; cx++) {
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
      _color.setHex(s.color).multiplyScalar(0.84);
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
    mesh.frustumCulled = false;
    if (options?.withColor) {
      _color.setHex(0xffffff);
      mesh.setColorAt(0, _color);
    }
    mesh.count = 0;
    this.root.add(mesh);
    return mesh;
  }

  private allocateStreamingBatches(
    sets: {
      asphaltSet: { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; aoMap: THREE.Texture };
      concreteSet: { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; aoMap: THREE.Texture };
      grassSet: { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; aoMap: THREE.Texture };
      brickSet: { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; aoMap: THREE.Texture };
      curtainSet: { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; aoMap: THREE.Texture };
      metalSet: { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; aoMap: THREE.Texture };
    },
    stuccoBump: THREE.Texture,
    foliageTex: THREE.Texture,
    signageTex: THREE.Texture,
    palmBarkNormal: THREE.Texture,
    isSoftwareGl: boolean,
  ): void {
    const blockSize = GAME_CONFIG.world.blockSizeMeters;
    const islandSize = blockSize - GAME_CONFIG.world.roadWidthMeters; // 102m

    // 1. Roads, markings & manholes
    this.asphaltMat = isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: sets.asphaltSet.map,
          normalMap: sets.asphaltSet.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: sets.asphaltSet.roughnessMap,
          roughness: 0.86,
          metalness: 0.06,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          map: sets.asphaltSet.map,
          normalMap: sets.asphaltSet.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: sets.asphaltSet.roughnessMap,
          roughness: 0.86,
          metalness: 0.05,
          clearcoat: 0.0,
          clearcoatRoughness: 0.14,
        });
    const roadGeo = new THREE.PlaneGeometry(blockSize, blockSize);
    roadGeo.rotateX(-Math.PI / 2);
    this.roadTiles = this.createInstancedMesh(roadGeo, this.asphaltMat, MAX_CHUNKS, { receiveShadow: true });

    this.sidewalkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sets.concreteSet.map,
      normalMap: sets.concreteSet.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: sets.concreteSet.roughnessMap,
      roughness: 0.85,
      metalness: 0.02,
    });
    const sidewalkGeo = new THREE.BoxGeometry(islandSize, 0.16, islandSize);
    this.sidewalkTiles = this.createInstancedMesh(sidewalkGeo, this.sidewalkMat, MAX_CHUNKS, {
      receiveShadow: true,
      withColor: true,
    });

    const curbMat = new THREE.MeshStandardMaterial({
      color: 0xb6b0a6,
      normalMap: sets.concreteSet.normalMap,
      roughness: 0.78,
      metalness: 0.05,
    });
    const curbGeo = createPerimeterCurbGeometry(islandSize + 0.25, 0.45, 0.21);
    this.curbBorders = this.createInstancedMesh(curbGeo, curbMat, MAX_CHUNKS * 2, {
      receiveShadow: true,
      withColor: true,
    });

    const parkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sets.grassSet.map,
      normalMap: sets.grassSet.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: sets.grassSet.roughnessMap,
      roughness: 0.9,
      metalness: 0.0,
    });
    const parkGeo = new THREE.BoxGeometry(islandSize - 9.2, 0.06, islandSize - 9.2);
    this.parkLawns = this.createInstancedMesh(parkGeo, parkMat, MAX_CHUNKS, {
      receiveShadow: true,
      withColor: true,
    });

    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xe6e8ec,
      roughness: 0.74,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const stripeGeo = new THREE.PlaneGeometry(0.55, 2.8);
    stripeGeo.rotateX(-Math.PI / 2);
    this.crosswalks = this.createInstancedMesh(stripeGeo, stripeMat, MAX_CROSSWALKS);

    const stopGeo = new THREE.PlaneGeometry(7.2, 0.48);
    stopGeo.rotateX(-Math.PI / 2);
    this.stopBars = this.createInstancedMesh(stopGeo, stripeMat, MAX_STOP_BARS);

    const dashGeo = new THREE.PlaneGeometry(0.22, 3.4);
    dashGeo.rotateX(-Math.PI / 2);
    this.laneDashes = this.createInstancedMesh(dashGeo, stripeMat, MAX_LANE_DASHES);

    const yellowMat = new THREE.MeshStandardMaterial({
      color: 0xdfb13b,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const doubleYellowGeo = new THREE.PlaneGeometry(0.42, 92);
    doubleYellowGeo.rotateX(-Math.PI / 2);
    this.centerYellowLines = this.createInstancedMesh(doubleYellowGeo, yellowMat, MAX_CENTER_LINES);

    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x2f343b,
      roughness: 0.56,
      metalness: 0.78,
    });
    const manholeGeo = new THREE.CylinderGeometry(0.48, 0.5, 0.03, 14);
    this.manholes = this.createInstancedMesh(manholeGeo, ironMat, MAX_MANHOLES);

    // 2. Architectural Materials & Geometries
    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const chamferGeo = createChamferedBuildingGeometry(0.08);
    const windowBayGeo = createWindowBayFrameGeometry();
    const balconyGeo = createBalconyModuleGeometry();
    const roofGeo = createHippedRoofGeometry();
    const barrelRoofGeo = createWarehouseBarrelRoofGeometry();
    const hvacGeo = createHvacUnitGeometry();
    const signGeo = new THREE.PlaneGeometry(1, 1);

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      bumpMap: stuccoBump,
      bumpScale: 0.028,
      roughness: 0.84,
      metalness: 0.04,
    });
    const brickMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sets.brickSet.map,
      normalMap: sets.brickSet.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: sets.brickSet.roughnessMap,
      roughness: 0.82,
      metalness: 0.05,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sets.metalSet.map,
      normalMap: sets.metalSet.normalMap,
      roughnessMap: sets.metalSet.roughnessMap,
      roughness: 0.54,
      metalness: 0.62,
    });
    this.curtainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sets.curtainSet.map,
      normalMap: sets.curtainSet.normalMap,
      roughnessMap: sets.curtainSet.roughnessMap,
      roughness: 0.16,
      metalness: 0.45,
      emissive: 0x2a241a,
      emissiveMap: sets.curtainSet.map,
      emissiveIntensity: 0.35,
    });
    const glassMat = isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.14,
          metalness: 0.32,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          roughness: 0.08,
          metalness: 0.25,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.4,
        });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.44,
      metalness: 0.58,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      bumpMap: stuccoBump,
      bumpScale: 0.02,
      roughness: 0.78,
      metalness: 0.1,
    });
    this.glowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffb35c,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    this.signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signageTex,
      emissive: 0xffffff,
      emissiveMap: signageTex,
      emissiveIntensity: 0.42,
      roughness: 0.35,
      side: THREE.DoubleSide,
    });

    this.wallBoxes = this.createInstancedMesh(unitBoxGeo, wallMat, MAX_WALL_BOXES, {
      castShadow: true,
      receiveShadow: true,
      withColor: true,
    });
    this.brickBoxes = this.createInstancedMesh(unitBoxGeo, brickMat, MAX_BRICK_BOXES, {
      castShadow: true,
      receiveShadow: true,
      withColor: true,
    });
    this.metalBoxes = this.createInstancedMesh(unitBoxGeo, metalMat, MAX_METAL_BOXES, {
      castShadow: true,
      receiveShadow: true,
      withColor: true,
    });
    this.curtainTowers = this.createInstancedMesh(chamferGeo, this.curtainMat, MAX_CURTAIN_TOWERS, {
      castShadow: true,
      receiveShadow: true,
      withColor: true,
    });
    this.glassBoxes = this.createInstancedMesh(unitBoxGeo, glassMat, MAX_GLASS_BOXES, {
      withColor: true,
    });
    this.windowFrames = this.createInstancedMesh(windowBayGeo, trimMat, MAX_WINDOW_FRAMES, {
      castShadow: false,
      withColor: true,
    });
    this.balconies = this.createInstancedMesh(balconyGeo, trimMat, MAX_BALCONIES, {
      castShadow: true,
      withColor: true,
    });
    this.hippedRoofs = this.createInstancedMesh(roofGeo, roofMat, MAX_ROOFS, {
      castShadow: true,
      withColor: true,
    });
    this.barrelRoofs = this.createInstancedMesh(barrelRoofGeo, metalMat, MAX_ROOFS, {
      castShadow: true,
      withColor: true,
    });
    this.trimBoxes = this.createInstancedMesh(unitBoxGeo, trimMat, MAX_TRIM_BOXES, {
      castShadow: true,
      withColor: true,
    });
    this.hvacUnits = this.createInstancedMesh(hvacGeo, trimMat, MAX_HVAC_UNITS, {
      castShadow: true,
      withColor: true,
    });
    this.glowBoxes = this.createInstancedMesh(unitBoxGeo, this.glowMat, MAX_GLOW_BOXES, {
      withColor: true,
    });
    this.signBoards = this.createInstancedMesh(signGeo, this.signMat, MAX_SIGNBOARDS);

    // 3. Streetlights, Traffic Signals, Utility Poles, Power Lines, Benches
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.34, metalness: 0.84 });
    this.bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff3db,
      emissive: 0xffc67c,
      emissiveIntensity: 1.0,
      roughness: 0.2,
    });
    const poleGeo = new THREE.CylinderGeometry(0.075, 0.13, 5.4, 8);
    const armGeo = new THREE.BoxGeometry(1.4, 0.09, 0.09);
    const bulbGeo = new THREE.BoxGeometry(0.46, 0.1, 0.24);
    const signalGeo = createTrafficSignalMastGeometry();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.88, metalness: 0.04 });
    const utilityPoleGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.6, 8);
    const cableGeo = createCatenaryCableGeometry(30);
    const cableMat = new THREE.MeshBasicMaterial({ color: 0x16191f });
    const benchGeo = createParkBenchGeometry();

    this.lampPoles = this.createInstancedMesh(poleGeo, poleMat, MAX_LAMPS, { castShadow: true });
    this.lampArms = this.createInstancedMesh(armGeo, poleMat, MAX_LAMPS);
    this.lampBulbs = this.createInstancedMesh(bulbGeo, this.bulbMat, MAX_LAMPS);
    this.trafficSignals = this.createInstancedMesh(signalGeo, poleMat, MAX_SIGNALS, { castShadow: true });
    this.utilityPoles = this.createInstancedMesh(utilityPoleGeo, woodMat, MAX_UTILITY_POLES, { castShadow: true });
    this.powerCables = this.createInstancedMesh(cableGeo, cableMat, MAX_UTILITY_POLES);
    this.benches = this.createInstancedMesh(benchGeo, woodMat, MAX_BENCHES, { castShadow: true });

    // 4. Vegetation: Royal Palms + Broadleaf Shade Trees + Street Bushes
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x7b6855,
      normalMap: palmBarkNormal,
      roughness: 0.9,
    });
    const shaftMat = new THREE.MeshStandardMaterial({ color: 0x3b6a35, roughness: 0.65 });
    const frondMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.58,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: foliageTex,
      alphaTest: 0.36,
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const palmTrunkGeo = new THREE.CylinderGeometry(0.14, 0.25, 5.8, 10);
    const shaftGeo = new THREE.CylinderGeometry(0.16, 0.14, 0.95, 8);
    const frondGeo = this.createPalmFrondGeometry();
    const treeTrunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 3.2, 8);
    const canopyGeo = createFoliageCrownGeometry();

    this.palmTrunks = this.createInstancedMesh(palmTrunkGeo, trunkMat, MAX_PALMS, { castShadow: true });
    this.palmShafts = this.createInstancedMesh(shaftGeo, shaftMat, MAX_PALMS);
    this.palmFronds = this.createInstancedMesh(frondGeo, frondMat, MAX_FRONDS, {
      castShadow: true,
      withColor: true,
    });
    this.treeTrunks = this.createInstancedMesh(treeTrunkGeo, woodMat, MAX_TREES, { castShadow: true });
    this.treeCanopies = this.createInstancedMesh(canopyGeo, foliageMat, MAX_TREES, {
      castShadow: true,
      withColor: true,
    });
    this.shrubs = this.createInstancedMesh(canopyGeo, foliageMat, MAX_SHRUBS, {
      castShadow: false,
      withColor: true,
    });

    this.shadowCastingMeshes.push(
      this.wallBoxes,
      this.brickBoxes,
      this.metalBoxes,
      this.curtainTowers,
      this.balconies,
      this.hippedRoofs,
      this.barrelRoofs,
      this.trimBoxes,
      this.hvacUnits,
      this.lampPoles,
      this.trafficSignals,
      this.palmTrunks,
      this.palmFronds,
      this.treeTrunks,
      this.treeCanopies,
    );

    this.disposables.push(
      this.asphaltMat,
      roadGeo,
      this.sidewalkMat,
      sidewalkGeo,
      curbMat,
      curbGeo,
      parkMat,
      parkGeo,
      stripeMat,
      stripeGeo,
      stopGeo,
      dashGeo,
      yellowMat,
      doubleYellowGeo,
      ironMat,
      manholeGeo,
      unitBoxGeo,
      chamferGeo,
      windowBayGeo,
      balconyGeo,
      roofGeo,
      barrelRoofGeo,
      hvacGeo,
      signGeo,
      wallMat,
      brickMat,
      metalMat,
      this.curtainMat,
      glassMat,
      trimMat,
      roofMat,
      this.glowMat,
      this.signMat,
      poleMat,
      this.bulbMat,
      poleGeo,
      armGeo,
      bulbGeo,
      signalGeo,
      woodMat,
      utilityPoleGeo,
      cableGeo,
      cableMat,
      benchGeo,
      trunkMat,
      shaftMat,
      frondMat,
      foliageMat,
      palmTrunkGeo,
      shaftGeo,
      frondGeo,
      treeTrunkGeo,
      canopyGeo,
    );
  }

  private createPalmFrondGeometry(): THREE.BufferGeometry {
    const geo = new THREE.PlaneGeometry(0.62, 2.95, 2, 6);
    geo.translate(0, 1.475, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = Math.max(0, Math.min(1, y / 2.95));
      const taper = Math.sin(Math.min(1, t * 0.95) * Math.PI) * 1.18 + 0.1;
      pos.setX(i, x * taper);
      const archZ = Math.pow(t, 1.75) * 1.22;
      const archY = Math.sin(t * Math.PI * 0.65) * 1.7 - Math.pow(t, 2.2) * 0.94;
      pos.setY(i, archY);
      pos.setZ(i, archZ);
    }
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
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
    this.rebuildActiveBatches(quality);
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
    rotY = 0,
  ): number {
    if (index >= maxCount) return index;
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, rotY, 0);
    _dummy.scale.set(sx, sy, sz);
    _dummy.updateMatrix();
    mesh.setMatrixAt(index, _dummy.matrix);
    _color.setHex(hex);
    mesh.setColorAt(index, _color);
    return index + 1;
  }

  private rebuildActiveBatches(quality: QualityLevel): void {
    const blockSize = GAME_CONFIG.world.blockSizeMeters;
    const halfBlock = blockSize * 0.5;
    const islandEdge = 51; // 60 - 9m half-road
    const propDensity = QUALITY_PRESETS[quality].propDensity;

    let roadCount = 0;
    let sidewalkCount = 0;
    let curbCount = 0;
    let parkCount = 0;
    let cwCount = 0;
    let stopCount = 0;
    let centerLineCount = 0;
    let dashCount = 0;
    let manholeCount = 0;

    let wallCount = 0;
    let brickCount = 0;
    let metalCount = 0;
    let curtainCount = 0;
    let glassCount = 0;
    let frameCount = 0;
    let balconyCount = 0;
    let hipRoofCount = 0;
    let barrelRoofCount = 0;
    let trimCount = 0;
    let hvacCount = 0;
    let glowCount = 0;
    let signCount = 0;

    let lampCount = 0;
    let signalCount = 0;
    let utilityCount = 0;
    let cableCount = 0;
    let benchCount = 0;
    let palmCount = 0;
    let frondCount = 0;
    let treeCount = 0;
    let shrubCount = 0;

    for (const plan of this.activePlans) {
      if (plan.isWater) {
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

      // 2. Raised sidewalk & granite curb perimeter
      if (sidewalkCount < MAX_CHUNKS) {
        _dummy.position.set(plan.centerX, 0.04, plan.centerZ);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.sidewalkTiles.setMatrixAt(sidewalkCount, _dummy.matrix);
        _color.setHex(plan.isPlaza ? 0xdbd3c8 : 0xffffff);
        this.sidewalkTiles.setColorAt(sidewalkCount, _color);
        sidewalkCount++;
      }
      if (curbCount < MAX_CHUNKS * 2) {
        _dummy.position.set(plan.centerX, 0.0, plan.centerZ);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.curbBorders.setMatrixAt(curbCount, _dummy.matrix);
        _color.setHex(0xb8b2a8);
        this.curbBorders.setColorAt(curbCount, _color);
        curbCount++;
      }

      // 3. Textured park grass lawn + stone planter border
      if (plan.isPark && parkCount < MAX_CHUNKS) {
        _dummy.position.set(plan.centerX, 0.12, plan.isPlaza ? plan.centerZ + 22 : plan.centerZ);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(plan.isPlaza ? 0.48 : 1, 1, plan.isPlaza ? 0.42 : 1);
        _dummy.updateMatrix();
        this.parkLawns.setMatrixAt(parkCount, _dummy.matrix);
        _color.setHex(plan.district === 'downtown' ? 0xe5f0dc : 0xf4f8ee);
        this.parkLawns.setColorAt(parkCount, _color);
        parkCount++;

        if (curbCount < MAX_CHUNKS * 2) {
          _dummy.position.set(plan.centerX, 0.07, plan.isPlaza ? plan.centerZ + 22 : plan.centerZ);
          _dummy.scale.set(plan.isPlaza ? 0.44 : 0.91, 1.0, plan.isPlaza ? 0.39 : 0.91);
          _dummy.updateMatrix();
          this.curbBorders.setMatrixAt(curbCount, _dummy.matrix);
          _color.setHex(0xc8bfb2);
          this.curbBorders.setColorAt(curbCount, _color);
          curbCount++;
        }
      }

      // 4. Road Centerlines, Dashed Lane Dividers, Stop Bars, Crosswalks & Manholes
      if (centerLineCount < MAX_CENTER_LINES) {
        _dummy.position.set(plan.centerX - halfBlock, 0.018, plan.centerZ);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.centerYellowLines.setMatrixAt(centerLineCount++, _dummy.matrix);
      }
      if (centerLineCount < MAX_CENTER_LINES) {
        _dummy.position.set(plan.centerX, 0.018, plan.centerZ - halfBlock);
        _dummy.rotation.set(0, Math.PI / 2, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.centerYellowLines.setMatrixAt(centerLineCount++, _dummy.matrix);
      }

      for (const laneOffset of [-4.4, 4.4]) {
        for (let d = -38; d <= 38; d += 12) {
          if (dashCount < MAX_LANE_DASHES) {
            _dummy.position.set(plan.centerX - halfBlock + laneOffset, 0.018, plan.centerZ + d);
            _dummy.rotation.set(0, 0, 0);
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            this.laneDashes.setMatrixAt(dashCount++, _dummy.matrix);
          }
          if (dashCount < MAX_LANE_DASHES) {
            _dummy.position.set(plan.centerX + d, 0.018, plan.centerZ - halfBlock + laneOffset);
            _dummy.rotation.set(0, Math.PI / 2, 0);
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            this.laneDashes.setMatrixAt(dashCount++, _dummy.matrix);
          }
        }
      }

      // Crosswalk zebra stripes + intersection stop bars
      for (let s = 0; s < 7 && cwCount < MAX_CROSSWALKS; s++) {
        const offset = -6.2 + s * 2.06;
        _dummy.position.set(plan.centerX + offset, 0.02, plan.centerZ - islandEdge - 2.0);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.crosswalks.setMatrixAt(cwCount++, _dummy.matrix);
      }
      for (let s = 0; s < 7 && cwCount < MAX_CROSSWALKS; s++) {
        const offset = -6.2 + s * 2.06;
        _dummy.position.set(plan.centerX - islandEdge - 2.0, 0.02, plan.centerZ + offset);
        _dummy.rotation.set(0, Math.PI / 2, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.crosswalks.setMatrixAt(cwCount++, _dummy.matrix);
      }
      if (stopCount < MAX_STOP_BARS) {
        _dummy.position.set(plan.centerX - 4.3, 0.02, plan.centerZ - islandEdge - 4.2);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.stopBars.setMatrixAt(stopCount++, _dummy.matrix);
      }
      if (stopCount < MAX_STOP_BARS) {
        _dummy.position.set(plan.centerX - islandEdge - 4.2, 0.02, plan.centerZ + 4.3);
        _dummy.rotation.set(0, Math.PI / 2, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.stopBars.setMatrixAt(stopCount++, _dummy.matrix);
      }

      // Cast-iron manhole covers along avenues
      if (manholeCount < MAX_MANHOLES && propDensity > 0.45) {
        _dummy.position.set(plan.centerX - halfBlock + 2.8, 0.008, plan.centerZ + 14);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.manholes.setMatrixAt(manholeCount++, _dummy.matrix);
      }

      // 5. Buildings with Architectural Facades, Window Frames, Balconies, Signage & Roofs
      for (const b of plan.buildings) {
        const c = this.emitBuildingParts(
          b,
          {
            wallCount,
            brickCount,
            metalCount,
            curtainCount,
            glassCount,
            frameCount,
            balconyCount,
            hipRoofCount,
            barrelRoofCount,
            trimCount,
            hvacCount,
            glowCount,
            signCount,
          },
          propDensity,
        );
        wallCount = c.wallCount;
        brickCount = c.brickCount;
        metalCount = c.metalCount;
        curtainCount = c.curtainCount;
        glassCount = c.glassCount;
        frameCount = c.frameCount;
        balconyCount = c.balconyCount;
        hipRoofCount = c.hipRoofCount;
        barrelRoofCount = c.barrelRoofCount;
        trimCount = c.trimCount;
        hvacCount = c.hvacCount;
        glowCount = c.glowCount;
        signCount = c.signCount;
      }

      // 6. Streetlights + Downtown Traffic Signal Masts + Suburban/Dock Utility Poles & Cables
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

        _dummy.position.set(lx - dir * 0.65, 5.4, lz);
        _dummy.updateMatrix();
        this.lampArms.setMatrixAt(lampCount, _dummy.matrix);

        _dummy.position.set(lx - dir * 1.2, 5.32, lz);
        _dummy.updateMatrix();
        this.lampBulbs.setMatrixAt(lampCount, _dummy.matrix);
        lampCount++;
      }

      if (plan.district === 'downtown' && signalCount < MAX_SIGNALS && propDensity >= 0.65) {
        _dummy.position.set(plan.centerX - islandEdge + 1.2, 0.08, plan.centerZ - islandEdge + 1.2);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.trafficSignals.setMatrixAt(signalCount++, _dummy.matrix);
      }

      if (plan.district !== 'downtown' && propDensity >= 0.65) {
        for (const ox of [-30, 0, 30]) {
          if (utilityCount >= MAX_UTILITY_POLES) break;
          const px = plan.centerX + ox;
          const pz = plan.centerZ - islandEdge + 1.0;
          _dummy.position.set(px, 3.8, pz);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.utilityPoles.setMatrixAt(utilityCount++, _dummy.matrix);
          if (ox < 30 && cableCount < MAX_UTILITY_POLES) {
            _dummy.position.set(px + 15, 7.3, pz);
            _dummy.rotation.set(0, 0, 0);
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            this.powerCables.setMatrixAt(cableCount++, _dummy.matrix);
          }
        }
      }

      // Park benches in plazas and parks
      if ((plan.isPark || plan.isPlaza) && propDensity >= 0.45) {
        const benchSlots: Array<[number, number, number]> = plan.isPlaza
          ? [
              [-9.5, -10, Math.PI * 0.5],
              [9.5, -10, -Math.PI * 0.5],
              [-11, 10, 0],
              [11, 10, Math.PI],
            ]
          : [
              [-12, 8, 0],
              [12, 8, Math.PI],
              [-18, 34, Math.PI * 0.5],
              [18, 34, -Math.PI * 0.5],
            ];
        for (const [bx, bz, rot] of benchSlots) {
          if (benchCount >= MAX_BENCHES) break;
          _dummy.position.set(plan.centerX + bx, 0.12, plan.centerZ + bz);
          _dummy.rotation.set(0, rot, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          this.benches.setMatrixAt(benchCount++, _dummy.matrix);
        }
      }

      // 7. Vegetation: Royal Palms, Broadleaf Canopy Trees & Shrubs
      const palmSlots: Array<[number, number, number]> = plan.isPlaza
        ? [
            [-9.5, -18, 1.02],
            [9.5, -18, 0.98],
            [-14, 14, 1.04],
            [14, 14, 0.98],
            [-26, 28, 1.08],
            [26, 28, 0.96],
            [-42, -44, 0.98],
            [42, -44, 1.04],
          ]
        : plan.isPark
          ? [
              [-28, 16, 1.02],
              [28, 16, 0.94],
              [-16, 36, 1.08],
              [16, 36, 0.98],
            ]
          : [
              [-islandEdge + 2.4, -44, 0.96],
              [islandEdge - 2.4, 44, 1.04],
            ];

      for (const [pxOff, pzOff, scale] of palmSlots) {
        if (palmCount >= MAX_PALMS) break;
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
        const frondsPerPalm = quality === 'low' ? 6 : 10;
        for (let f = 0; f < frondsPerPalm && frondCount < MAX_FRONDS; f++) {
          const tier = f < frondsPerPalm * 0.5 ? 0 : 1;
          const halfN = Math.ceil(frondsPerPalm * 0.5);
          const yaw = (f / halfN) * Math.PI * 2 + tier * 0.62 + palmCount * 0.7;
          const pitch = tier === 0 ? 0.14 : 0.52;
          _dummy.position.set(wx, crownY, wz);
          _dummy.rotation.set(pitch, yaw, 0, 'YXZ');
          const fScale = scale * (tier === 0 ? 0.96 : 1.15);
          _dummy.scale.set(fScale, fScale, fScale);
          _dummy.updateMatrix();
          this.palmFronds.setMatrixAt(frondCount, _dummy.matrix);
          _color.setHSL(0.29 + (f % 3) * 0.02, 0.44, 0.28 + tier * 0.05);
          this.palmFronds.setColorAt(frondCount, _color);
          frondCount++;
        }
        palmCount++;
      }

      // Broadleaf Shade Trees in Parks, Plazas & Suburbs
      const treeSlots: Array<[number, number, number]> = plan.isPlaza
        ? [
            [-9, -32, 2.2],
            [9, -32, 2.3],
            [-22, 18, 2.4],
            [22, 18, 2.2],
          ]
        : plan.isPark
          ? [
              [-32, -26, 2.5],
              [30, -24, 2.2],
              [-6, 36, 2.6],
              [24, 24, 2.1],
            ]
          : plan.district === 'suburbs'
            ? [
                [-islandEdge + 2.5, 16, 2.0],
                [islandEdge - 2.5, -18, 2.1],
              ]
            : [];
      for (const [txOff, tzOff, scale] of treeSlots) {
        if (treeCount >= MAX_TREES) break;
        const wx = plan.centerX + txOff;
        const wz = plan.centerZ + tzOff;
        if (Math.hypot(wx, wz) < 6) continue;

        _dummy.position.set(wx, 1.5, wz);
        _dummy.rotation.set(0, treeCount * 1.1, 0);
        _dummy.scale.set(scale * 0.45, 1.0, scale * 0.45);
        _dummy.updateMatrix();
        this.treeTrunks.setMatrixAt(treeCount, _dummy.matrix);

        _dummy.position.set(wx, 2.35, wz);
        _dummy.rotation.set(0, treeCount * 0.7, 0);
        _dummy.scale.set(scale, scale * 0.9, scale);
        _dummy.updateMatrix();
        this.treeCanopies.setMatrixAt(treeCount, _dummy.matrix);
        _color.setHSL(0.28 + (treeCount % 4) * 0.02, 0.45, 0.85);
        this.treeCanopies.setColorAt(treeCount, _color);
        treeCount++;
      }

      // Trimmed street bushes / hedges
      if (propDensity >= 0.45) {
        const bushSlots: Array<[number, number, number]> = plan.isPlaza
          ? [
              [-8.2, -13, 0.95],
              [8.2, -13, 0.95],
              [-8.2, -6, 0.95],
              [8.2, -6, 0.95],
              [-15, 22, 1.1],
              [15, 22, 1.0],
            ]
          : plan.isPark
            ? [
                [-9, 10, 1.05],
                [9, 10, 0.95],
                [-15, 22, 1.1],
                [15, 22, 1.0],
                [-24, 14, 0.92],
                [24, 14, 1.05],
              ]
            : [
                [-islandEdge + 2.2, -16, 0.85],
                [islandEdge - 2.2, 16, 0.85],
              ];
        for (const [bxOff, bzOff, bScale] of bushSlots) {
          if (shrubCount >= MAX_SHRUBS) break;
          const wx = plan.centerX + bxOff;
          const wz = plan.centerZ + bzOff;
          if (Math.hypot(wx, wz) < 5) continue;
          _dummy.position.set(wx, 0.14, wz);
          _dummy.rotation.set(0, shrubCount * 1.3, 0);
          _dummy.scale.set(bScale * 1.05, bScale * 0.72, bScale * 1.05);
          _dummy.updateMatrix();
          this.shrubs.setMatrixAt(shrubCount, _dummy.matrix);
          _color.setHSL(0.29, 0.48, 0.82);
          this.shrubs.setColorAt(shrubCount, _color);
          shrubCount++;
        }
      }
    }

    const updates: Array<[THREE.InstancedMesh, number, boolean]> = [
      [this.roadTiles, roadCount, false],
      [this.sidewalkTiles, sidewalkCount, true],
      [this.curbBorders, curbCount, true],
      [this.parkLawns, parkCount, true],
      [this.crosswalks, cwCount, false],
      [this.stopBars, stopCount, false],
      [this.centerYellowLines, centerLineCount, false],
      [this.laneDashes, dashCount, false],
      [this.manholes, manholeCount, false],
      [this.wallBoxes, wallCount, true],
      [this.brickBoxes, brickCount, true],
      [this.metalBoxes, metalCount, true],
      [this.curtainTowers, curtainCount, true],
      [this.glassBoxes, glassCount, true],
      [this.windowFrames, frameCount, true],
      [this.balconies, balconyCount, true],
      [this.hippedRoofs, hipRoofCount, true],
      [this.barrelRoofs, barrelRoofCount, true],
      [this.trimBoxes, trimCount, true],
      [this.hvacUnits, hvacCount, true],
      [this.glowBoxes, glowCount, true],
      [this.signBoards, signCount, false],
      [this.lampPoles, lampCount, false],
      [this.lampArms, lampCount, false],
      [this.lampBulbs, lampCount, false],
      [this.trafficSignals, signalCount, false],
      [this.utilityPoles, utilityCount, false],
      [this.powerCables, cableCount, false],
      [this.benches, benchCount, false],
      [this.palmTrunks, palmCount, false],
      [this.palmShafts, palmCount, false],
      [this.palmFronds, frondCount, true],
      [this.treeTrunks, treeCount, false],
      [this.treeCanopies, treeCount, true],
      [this.shrubs, shrubCount, true],
    ];

    for (const [mesh, count, hasColor] of updates) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (hasColor && mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private emitBuildingParts(
    b: BuildingFootprint,
    counts: {
      wallCount: number;
      brickCount: number;
      metalCount: number;
      curtainCount: number;
      glassCount: number;
      frameCount: number;
      balconyCount: number;
      hipRoofCount: number;
      barrelRoofCount: number;
      trimCount: number;
      hvacCount: number;
      glowCount: number;
      signCount: number;
    },
    propDensity: number,
  ) {
    let {
      wallCount,
      brickCount,
      metalCount,
      curtainCount,
      glassCount,
      frameCount,
      balconyCount,
      hipRoofCount,
      barrelRoofCount,
      trimCount,
      hvacCount,
      glowCount,
      signCount,
    } = counts;

    // 1. Architectural granite base plinth
    trimCount = this.setBoxInstance(
      this.trimBoxes,
      trimCount,
      MAX_TRIM_BOXES,
      b.centerX,
      0.44,
      b.centerZ,
      b.width + 0.45,
      0.72,
      b.depth + 0.45,
      0x343a44,
    );

    if (b.category === 'skyscraper') {
      // Chamfered glass curtain-wall skyscraper shaft + concrete spandrel base + lobby entrance
      wallCount = this.setBoxInstance(
        this.wallBoxes,
        wallCount,
        MAX_WALL_BOXES,
        b.centerX,
        2.3,
        b.centerZ,
        b.width,
        4.4,
        b.depth,
        b.wallColor,
      );
      curtainCount = this.setBoxInstance(
        this.curtainTowers,
        curtainCount,
        MAX_CURTAIN_TOWERS,
        b.centerX,
        (b.height - 4.0) * 0.5 + 4.4,
        b.centerZ,
        b.width * 0.96,
        b.height - 4.0,
        b.depth * 0.96,
        0xdce9f2,
      );
      // Lobby glass doors & 3D architectural window frames on ground floor
      glassCount = this.setBoxInstance(
        this.glassBoxes,
        glassCount,
        MAX_GLASS_BOXES,
        b.centerX,
        2.1,
        b.centerZ,
        b.width * 0.56,
        3.1,
        b.depth + 0.12,
        0x16384e,
      );
      glassCount = this.setBoxInstance(
        this.glassBoxes,
        glassCount,
        MAX_GLASS_BOXES,
        b.centerX,
        2.1,
        b.centerZ,
        b.width + 0.12,
        3.1,
        b.depth * 0.56,
        0x16384e,
      );
      if (propDensity >= 0.45) {
        for (const [fx, fz, fw, rot] of [
          [b.centerX, b.centerZ + b.depth * 0.5 + 0.08, b.width * 0.56, 0],
          [b.centerX, b.centerZ - b.depth * 0.5 - 0.08, b.width * 0.56, Math.PI],
          [b.centerX + b.width * 0.5 + 0.08, b.centerZ, b.depth * 0.56, Math.PI * 0.5],
          [b.centerX - b.width * 0.5 - 0.08, b.centerZ, b.depth * 0.56, -Math.PI * 0.5],
        ] as Array<[number, number, number, number]>) {
          frameCount = this.setBoxInstance(
            this.windowFrames,
            frameCount,
            MAX_WINDOW_FRAMES,
            fx,
            2.1,
            fz,
            fw,
            3.1,
            1.0,
            0x2d333c,
            rot,
          );
        }
      }
    } else if (b.category === 'warehouse') {
      // Corrugated steel warehouse + arched barrel vault roof + loading dock shutters
      metalCount = this.setBoxInstance(
        this.metalBoxes,
        metalCount,
        MAX_METAL_BOXES,
        b.centerX,
        b.height * 0.5 + 0.12,
        b.centerZ,
        b.width,
        b.height,
        b.depth,
        b.wallColor,
      );
      barrelRoofCount = this.setBoxInstance(
        this.barrelRoofs,
        barrelRoofCount,
        MAX_ROOFS,
        b.centerX,
        b.height + 0.1,
        b.centerZ,
        b.width + 0.4,
        2.4,
        b.depth + 0.4,
        0x66707a,
      );
      // Loading bay shutter doors
      trimCount = this.setBoxInstance(
        this.trimBoxes,
        trimCount,
        MAX_TRIM_BOXES,
        b.centerX,
        2.1,
        b.centerZ + b.depth * 0.5 + 0.08,
        b.width * 0.55,
        3.4,
        0.16,
        0x3e4650,
      );
    } else if (b.category === 'gas_station') {
      brickCount = this.setBoxInstance(
        this.brickBoxes,
        brickCount,
        MAX_BRICK_BOXES,
        b.centerX,
        b.height * 0.5 + 0.12,
        b.centerZ,
        b.width,
        b.height,
        b.depth,
        b.wallColor,
      );
      trimCount = this.setBoxInstance(
        this.trimBoxes,
        trimCount,
        MAX_TRIM_BOXES,
        b.centerX,
        4.65,
        b.centerZ + b.depth * 0.35,
        b.width * 0.92,
        0.6,
        b.depth * 0.65,
        0xe2e8f0,
      );
      glowCount = this.setBoxInstance(
        this.glowBoxes,
        glowCount,
        MAX_GLOW_BOXES,
        b.centerX,
        4.65,
        b.centerZ + b.depth * 0.35,
        b.width * 0.94,
        0.18,
        b.depth * 0.67,
        b.accentColor,
      );
    } else {
      // Mid-rise Brick or Coastal Stucco architectural block with framed 3D window bays
      const useBrick = b.category === 'shop' || b.category === 'office';
      if (useBrick) {
        brickCount = this.setBoxInstance(
          this.brickBoxes,
          brickCount,
          MAX_BRICK_BOXES,
          b.centerX,
          b.height * 0.5 + 0.12,
          b.centerZ,
          b.width,
          b.height,
          b.depth,
          b.wallColor,
        );
      } else {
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
      }

      // Ground-floor storefront display glass & frames for commercial buildings
      if (useBrick && propDensity >= 0.45) {
        glassCount = this.setBoxInstance(
          this.glassBoxes,
          glassCount,
          MAX_GLASS_BOXES,
          b.centerX,
          2.05,
          b.centerZ,
          b.width + 0.08,
          2.4,
          b.depth * 0.64,
          0x16384e,
        );
        glassCount = this.setBoxInstance(
          this.glassBoxes,
          glassCount,
          MAX_GLASS_BOXES,
          b.centerX,
          2.05,
          b.centerZ,
          b.width * 0.64,
          2.4,
          b.depth + 0.08,
          0x16384e,
        );
        for (const [fx, fz, fw, rot] of [
          [b.centerX, b.centerZ + b.depth * 0.5 + 0.06, b.width * 0.64, 0],
          [b.centerX, b.centerZ - b.depth * 0.5 - 0.06, b.width * 0.64, Math.PI],
          [b.centerX + b.width * 0.5 + 0.06, b.centerZ, b.depth * 0.64, Math.PI * 0.5],
          [b.centerX - b.width * 0.5 - 0.06, b.centerZ, b.depth * 0.64, -Math.PI * 0.5],
        ] as Array<[number, number, number, number]>) {
          frameCount = this.setBoxInstance(
            this.windowFrames,
            frameCount,
            MAX_WINDOW_FRAMES,
            fx,
            2.05,
            fz,
            fw,
            2.4,
            1.0,
            0x2d333c,
            rot,
          );
        }
      }

      // Recessed framed window bays + glass per story
      const floors = Math.min(5, Math.max(1, Math.floor((b.height - 2) / 4.2)));
      for (let f = 1; f <= floors; f++) {
        const yLevel = 1.2 + f * 3.8;
        if (yLevel > b.height - 1.2) break;
        const winH = 1.85;
        const winW = b.width * 0.72;
        const winD = b.depth * 0.72;

        // Glazing core slightly proud of wall
        glassCount = this.setBoxInstance(
          this.glassBoxes,
          glassCount,
          MAX_GLASS_BOXES,
          b.centerX,
          yLevel,
          b.centerZ,
          b.width + 0.08,
          winH,
          winD,
          b.glassColor,
        );
        glassCount = this.setBoxInstance(
          this.glassBoxes,
          glassCount,
          MAX_GLASS_BOXES,
          b.centerX,
          yLevel,
          b.centerZ,
          winW,
          winH,
          b.depth + 0.08,
          b.glassColor,
        );

        // 3D Window frames & sills on all 4 facades
        if (propDensity >= 0.45) {
          frameCount = this.setBoxInstance(
            this.windowFrames,
            frameCount,
            MAX_WINDOW_FRAMES,
            b.centerX,
            yLevel,
            b.centerZ + b.depth * 0.5 + 0.06,
            winW,
            winH,
            1.0,
            0xd8d2c8,
            0,
          );
          frameCount = this.setBoxInstance(
            this.windowFrames,
            frameCount,
            MAX_WINDOW_FRAMES,
            b.centerX,
            yLevel,
            b.centerZ - b.depth * 0.5 - 0.06,
            winW,
            winH,
            1.0,
            0xd8d2c8,
            Math.PI,
          );
          frameCount = this.setBoxInstance(
            this.windowFrames,
            frameCount,
            MAX_WINDOW_FRAMES,
            b.centerX + b.width * 0.5 + 0.06,
            yLevel,
            b.centerZ,
            winD,
            winH,
            1.0,
            0xd8d2c8,
            Math.PI * 0.5,
          );
          frameCount = this.setBoxInstance(
            this.windowFrames,
            frameCount,
            MAX_WINDOW_FRAMES,
            b.centerX - b.width * 0.5 - 0.06,
            yLevel,
            b.centerZ,
            winD,
            winH,
            1.0,
            0xd8d2c8,
            -Math.PI * 0.5,
          );
        }

        // Architectural balconies with guardrails
        if (b.hasBalconies && f % 2 === 1 && propDensity >= 0.65) {
          balconyCount = this.setBoxInstance(
            this.balconies,
            balconyCount,
            MAX_BALCONIES,
            b.centerX,
            yLevel - 0.95,
            b.centerZ + b.depth * 0.5 + 0.72,
            b.width * 0.42,
            1.0,
            1.45,
            0xd2cbc0,
            0,
          );
          balconyCount = this.setBoxInstance(
            this.balconies,
            balconyCount,
            MAX_BALCONIES,
            b.centerX,
            yLevel - 0.95,
            b.centerZ - b.depth * 0.5 - 0.72,
            b.width * 0.42,
            1.0,
            1.45,
            0xd2cbc0,
            Math.PI,
          );
        }
      }

      // Pitched terracotta roofs for suburban homes
      if (b.category === 'residential' && b.height <= 17) {
        hipRoofCount = this.setBoxInstance(
          this.hippedRoofs,
          hipRoofCount,
          MAX_ROOFS,
          b.centerX,
          b.height + 2.2,
          b.centerZ,
          b.width + 1.1,
          4.2,
          b.depth + 1.1,
          0x9c4a35,
        );
      }
    }

    // 2. Rooftop Cornice Coping & Setbacks / HVAC Chillers
    if (b.category !== 'residential' || b.height > 17) {
      trimCount = this.setBoxInstance(
        this.trimBoxes,
        trimCount,
        MAX_TRIM_BOXES,
        b.centerX,
        b.height + 0.36,
        b.centerZ,
        b.width + 0.55,
        0.54,
        b.depth + 0.55,
        0x262b33,
      );
    }

    if (b.hasSetback) {
      const sbH = Math.max(5, b.height * 0.22);
      const sbY = b.height + sbH * 0.5 + 0.4;
      curtainCount = this.setBoxInstance(
        this.curtainTowers,
        curtainCount,
        MAX_CURTAIN_TOWERS,
        b.centerX,
        sbY,
        b.centerZ,
        b.width * 0.62,
        sbH,
        b.depth * 0.62,
        0xd6e6f2,
      );
      trimCount = this.setBoxInstance(
        this.trimBoxes,
        trimCount,
        MAX_TRIM_BOXES,
        b.centerX,
        b.height + sbH + 2.4,
        b.centerZ,
        0.52,
        4.4,
        0.52,
        0x363d47,
      );
      if (b.height > 40) {
        glowCount = this.setBoxInstance(
          this.glowBoxes,
          glowCount,
          MAX_GLOW_BOXES,
          b.centerX,
          b.height + sbH + 4.8,
          b.centerZ,
          0.85,
          0.55,
          0.85,
          b.accentColor,
        );
      }
    } else if (b.category !== 'residential' || b.height > 17) {
      hvacCount = this.setBoxInstance(
        this.hvacUnits,
        hvacCount,
        MAX_HVAC_UNITS,
        b.centerX - b.width * 0.18,
        b.height + 0.6,
        b.centerZ - b.depth * 0.14,
        Math.min(3.4, b.width * 0.22),
        1.1,
        Math.min(3.4, b.depth * 0.22),
        0x5a6470,
      );
    }

    // 3. Storefront Awnings, Illuminated Signs & Civic Landmarks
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
      // Sleek dark architectural entrance canopy + ground-floor storefront cornice (no loud wrap-around yellow strip)
      trimCount = this.setBoxInstance(
        this.trimBoxes,
        trimCount,
        MAX_TRIM_BOXES,
        b.centerX,
        3.75,
        b.centerZ,
        b.width + 0.45,
        0.24,
        b.depth + 0.45,
        0x2a3038,
      );
      trimCount = this.setBoxInstance(
        this.trimBoxes,
        trimCount,
        MAX_TRIM_BOXES,
        b.centerX,
        3.55,
        b.centerZ + b.depth * 0.5 + 1.05,
        Math.min(10, b.width * 0.44),
        0.22,
        2.1,
        0x1f252d,
      );
      if ((b.category === 'shop' || b.category === 'office') && signCount < MAX_SIGNBOARDS) {
        _dummy.position.set(b.centerX, 4.35, b.centerZ + b.depth * 0.5 + 0.28);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(Math.min(10, b.width * 0.55), 1.6, 1);
        _dummy.updateMatrix();
        this.signBoards.setMatrixAt(signCount++, _dummy.matrix);
      }
    }

    return {
      wallCount,
      brickCount,
      metalCount,
      curtainCount,
      glassCount,
      frameCount,
      balconyCount,
      hipRoofCount,
      barrelRoofCount,
      trimCount,
      hvacCount,
      glowCount,
      signCount,
    };
  }

  public setWeatherState(isRain: boolean, isSoftwareGl: boolean): void {
    if (!this.asphaltMat) return;
    if (isRain) {
      this.asphaltMat.roughness = 0.16;
      this.asphaltMat.envMapIntensity = 1.65;
      if (!isSoftwareGl && 'clearcoat' in this.asphaltMat) {
        this.asphaltMat.clearcoat = 0.92;
        this.asphaltMat.clearcoatRoughness = 0.1;
      }
      this.sidewalkMat.roughness = 0.34;
    } else {
      this.asphaltMat.roughness = 0.86;
      this.asphaltMat.envMapIntensity = 1.0;
      if (!isSoftwareGl && 'clearcoat' in this.asphaltMat) {
        this.asphaltMat.clearcoat = 0.0;
      }
      this.sidewalkMat.roughness = 0.85;
    }
    this.asphaltMat.needsUpdate = true;
    this.sidewalkMat.needsUpdate = true;
  }

  public setTimeOfDayState(emissiveMultiplier: number): void {
    if (!this.bulbMat) return;
    this.bulbMat.emissiveIntensity = 1.0 * emissiveMultiplier;
    this.glowMat.emissiveIntensity = 0.65 * emissiveMultiplier;
    this.signMat.emissiveIntensity = 0.45 * emissiveMultiplier;
    this.curtainMat.emissiveIntensity = 0.32 * emissiveMultiplier;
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
