import * as THREE from 'three';
import {
  GAME_CONFIG,
  QUALITY_PRESETS,
  VEHICLE_ARCHETYPES,
  type QualityLevel,
  type VehicleArchetypeId,
} from '../config/config';
import type { AssetManager } from '../assets/AssetManager';
import type { CityWorld } from '../world/CityWorld';
import {
  computeExitPosition,
  findNearestEnterableVehicle,
  resolveVehicleBuildingCollision,
  stepVehicleKinematics,
  type VehicleDriveInput,
  type VehicleKinematicsState,
} from './vehiclePhysicsMath';
import { VehicleFactory, type VehicleVisualRig } from './VehicleFactory';

export interface VehicleEntity {
  id: string;
  archetype: VehicleArchetypeId;
  displayName: string;
  isTraffic: boolean;
  laneAxis: 'x' | 'z';
  laneDir: 1 | -1;
  laneCoord: number;
  cruiseSpeed: number;
  kinematics: VehicleKinematicsState;
  rig: VehicleVisualRig;
}

export interface VehicleRadarMarker {
  id: string;
  x: number;
  z: number;
  isPolice: boolean;
  isActive: boolean;
}

export class VehicleManager {
  public readonly root = new THREE.Group();
  private factory = new VehicleFactory();
  private vehicles: VehicleEntity[] = [];
  private activeVehicleId: string | null = null;
  private isSoftwareGl = false;
  private headlightBoost = 1.0;
  private playerHeadlightSpot: THREE.SpotLight | null = null;

  public async initialize(assetManager: AssetManager, world: CityWorld, isSoftwareGl: boolean): Promise<void> {
    this.root.name = 'SolisCoastVehicles';
    this.isSoftwareGl = isSoftwareGl;

    if (!isSoftwareGl) {
      this.playerHeadlightSpot = new THREE.SpotLight(0xfff1d6, 0, 42, Math.PI / 5, 0.45, 1.4);
      this.root.add(this.playerHeadlightSpot);
      this.root.add(this.playerHeadlightSpot.target);
    }

    // 1. Hero parked vehicles near central downtown plaza & neighborhood curbs
    const parkedSpecs: Array<{
      id: string;
      archetype: VehicleArchetypeId;
      colorIdx: number;
      x: number;
      z: number;
      yaw: number;
    }> = [
      { id: 'hero_coupe', archetype: 'coupe', colorIdx: 0, x: 2.8, z: -3.6, yaw: Math.PI * 0.94 },
      { id: 'hero_police', archetype: 'police', colorIdx: 0, x: -5.5, z: -25.0, yaw: Math.PI },
      { id: 'hero_sedan', archetype: 'sedan', colorIdx: 2, x: 18.0, z: -55.2, yaw: Math.PI * 0.5 },
      { id: 'hero_suv', archetype: 'suv', colorIdx: 0, x: -55.2, z: -14.0, yaw: 0 },
      { id: 'hero_van', archetype: 'van', colorIdx: 1, x: 185.0, z: -55.2, yaw: Math.PI * 0.5 },
      { id: 'plaza_coupe_2', archetype: 'coupe', colorIdx: 1, x: -24.0, z: 55.2, yaw: -Math.PI * 0.5 },
    ];

    for (const p of parkedSpecs) {
      await this.spawnVehicle(
        p.id,
        p.archetype,
        p.colorIdx,
        p.x,
        p.z,
        p.yaw,
        false,
        'z',
        1,
        p.x,
        0,
        assetManager,
        world,
      );
    }

    // 2. Autonomous traffic cruising along the 120m city avenue grid (lanes at k*120 + 60 +- 4.2)
    const archetypes: VehicleArchetypeId[] = ['sedan', 'coupe', 'suv', 'van', 'police', 'sedan', 'coupe'];
    const trafficRoutes: Array<{
      axis: 'x' | 'z';
      dir: 1 | -1;
      laneCoord: number;
      progress: number;
      archetype: VehicleArchetypeId;
      colorIdx: number;
    }> = [
      // North-South avenues at x = -60, +60, +180
      { axis: 'z', dir: -1, laneCoord: 64.2, progress: -22, archetype: 'sedan', colorIdx: 0 },
      { axis: 'z', dir: 1, laneCoord: 55.8, progress: -115, archetype: 'suv', colorIdx: 1 },
      { axis: 'z', dir: -1, laneCoord: -55.8, progress: 38, archetype: 'coupe', colorIdx: 2 },
      { axis: 'z', dir: 1, laneCoord: -64.2, progress: -85, archetype: 'police', colorIdx: 0 },
      { axis: 'z', dir: -1, laneCoord: 184.2, progress: 15, archetype: 'van', colorIdx: 0 },
      { axis: 'z', dir: 1, laneCoord: 175.8, progress: -70, archetype: 'sedan', colorIdx: 3 },
      { axis: 'z', dir: -1, laneCoord: -175.8, progress: -10, archetype: 'suv', colorIdx: 2 },
      // East-West avenues at z = -60, +60, -180
      { axis: 'x', dir: 1, laneCoord: -55.8, progress: -32, archetype: 'coupe', colorIdx: 3 },
      { axis: 'x', dir: -1, laneCoord: -64.2, progress: 74, archetype: 'sedan', colorIdx: 1 },
      { axis: 'x', dir: 1, laneCoord: 64.2, progress: -95, archetype: 'van', colorIdx: 2 },
      { axis: 'x', dir: -1, laneCoord: 55.8, progress: 42, archetype: 'police', colorIdx: 0 },
      { axis: 'x', dir: 1, laneCoord: -175.8, progress: 10, archetype: 'sedan', colorIdx: 4 },
      { axis: 'x', dir: -1, laneCoord: -184.2, progress: 110, archetype: 'suv', colorIdx: 4 },
      { axis: 'x', dir: 1, laneCoord: 184.2, progress: -55, archetype: 'coupe', colorIdx: 4 },
    ];

    for (let i = 0; i < trafficRoutes.length; i++) {
      const r = trafficRoutes[i];
      const x = r.axis === 'z' ? r.laneCoord : r.progress;
      const z = r.axis === 'z' ? r.progress : r.laneCoord;
      const yaw = r.axis === 'z' ? (r.dir === 1 ? 0 : Math.PI) : r.dir === 1 ? Math.PI * 0.5 : -Math.PI * 0.5;
      const arch = archetypes[i % archetypes.length] === 'police' && r.archetype !== 'police' ? r.archetype : r.archetype;
      await this.spawnVehicle(
        `traffic_${i}`,
        arch,
        r.colorIdx,
        x,
        z,
        yaw,
        true,
        r.axis,
        r.dir,
        r.laneCoord,
        GAME_CONFIG.vehicles.trafficCruiseSpeed + (i % 3) * 1.3,
        assetManager,
        world,
      );
    }
  }

  private async spawnVehicle(
    id: string,
    archetype: VehicleArchetypeId,
    colorIdx: number,
    x: number,
    z: number,
    yaw: number,
    isTraffic: boolean,
    laneAxis: 'x' | 'z',
    laneDir: 1 | -1,
    laneCoord: number,
    cruiseSpeed: number,
    assetManager: AssetManager,
    world: CityWorld,
  ): Promise<void> {
    const spec = VEHICLE_ARCHETYPES[archetype];
    const paint = spec.defaultColors[colorIdx % spec.defaultColors.length];
    const rig = await this.factory.createVehicleRig(archetype, paint, assetManager, this.isSoftwareGl);

    const floorY = world.getFloorHeightAt(x, z);
    rig.root.position.set(x, floorY, z);
    rig.root.rotation.y = yaw;
    this.root.add(rig.root);

    this.vehicles.push({
      id,
      archetype,
      displayName: spec.displayName,
      isTraffic,
      laneAxis,
      laneDir,
      laneCoord,
      cruiseSpeed,
      kinematics: {
        x,
        z,
        yaw,
        vx: 0,
        vz: 0,
        speed: 0,
        steerAngle: 0,
        wheelSpin: 0,
      },
      rig,
    });
  }

  public getActiveVehicle(): VehicleEntity | null {
    if (!this.activeVehicleId) return null;
    return this.vehicles.find((v) => v.id === this.activeVehicleId) ?? null;
  }

  public getNearestEnterable(playerX: number, playerZ: number): VehicleEntity | null {
    if (this.activeVehicleId) return null;
    const candidates = this.vehicles
      .filter((v) => v.rig.root.visible)
      .map((v) => ({ id: v.id, x: v.kinematics.x, z: v.kinematics.z, entity: v }));
    const match = findNearestEnterableVehicle(playerX, playerZ, candidates, GAME_CONFIG.vehicles.enterRadius);
    return match ? match.entity : null;
  }

  public enterVehicle(vehicleId: string): VehicleEntity | null {
    const target = this.vehicles.find((v) => v.id === vehicleId);
    if (!target) return null;
    this.activeVehicleId = target.id;
    target.isTraffic = false; // Player claims ownership
    return target;
  }

  public exitActiveVehicle(world: CityWorld): { x: number; z: number } | null {
    const active = this.getActiveVehicle();
    if (!active) return null;
    const spec = VEHICLE_ARCHETYPES[active.archetype];
    const colliders = world.getNearbyColliders(active.kinematics.x, active.kinematics.z);
    const exitPos = computeExitPosition(
      active.kinematics.x,
      active.kinematics.z,
      active.kinematics.yaw,
      spec.width,
      GAME_CONFIG.player.collisionRadius,
      colliders,
    );
    this.activeVehicleId = null;
    return exitPos;
  }

  public updateFixed(
    dt: number,
    driveInput: VehicleDriveInput,
    focusX: number,
    focusZ: number,
    playerX: number,
    playerZ: number,
    isPlayerOnFoot: boolean,
    world: CityWorld,
  ): void {
    const wrapRadius = GAME_CONFIG.vehicles.trafficWrapRadius;
    const maxEastX = Math.min(GAME_CONFIG.player.boundsHalfWidth, GAME_CONFIG.world.oceanCoastlineX - 3.2);
    const maxExtent = GAME_CONFIG.player.boundsHalfLength;

    for (const v of this.vehicles) {
      if (!v.rig.root.visible) continue;
      const spec = VEHICLE_ARCHETYPES[v.archetype];
      const isPlayerCar = v.id === this.activeVehicleId;

      if (isPlayerCar) {
        v.kinematics = stepVehicleKinematics(v.kinematics, driveInput, spec, dt);
        const colliders = world.getNearbyColliders(v.kinematics.x, v.kinematics.z);
        const col = resolveVehicleBuildingCollision(
          v.kinematics.x,
          v.kinematics.z,
          v.kinematics.yaw,
          spec.width,
          spec.length,
          v.kinematics.vx,
          v.kinematics.vz,
          colliders,
        );
        v.kinematics.x = Math.max(-maxExtent, Math.min(maxEastX, col.x));
        v.kinematics.z = Math.max(-maxExtent, Math.min(maxExtent, col.z));
        v.kinematics.vx = col.vx;
        v.kinematics.vz = col.vz;
        if (col.collided) {
          v.kinematics.speed = Math.hypot(col.vx, col.vz) * Math.sign(v.kinematics.speed || 1);
        }

        // Visual brake light intensity
        v.rig.brakeLightsMat.emissiveIntensity =
          (driveInput.throttle < -0.1 || driveInput.handbrake ? 1.65 : 0.55) * this.headlightBoost;
        v.rig.headlightMat.emissiveIntensity = 1.1 * this.headlightBoost;
      } else if (v.isTraffic) {
        // Autonomous lane cruising with ahead-obstacle braking
        let blocked = false;
        const fx = Math.sin(v.kinematics.yaw);
        const fz = Math.cos(v.kinematics.yaw);

        if (isPlayerOnFoot) {
          const pdx = playerX - v.kinematics.x;
          const pdz = playerZ - v.kinematics.z;
          const forwardDot = pdx * fx + pdz * fz;
          const sideDot = Math.abs(pdx * fz - pdz * fx);
          if (forwardDot > 0 && forwardDot < 11 && sideDot < 2.1) {
            blocked = true;
          }
        }

        if (!blocked) {
          for (const other of this.vehicles) {
            if (other === v || !other.rig.root.visible) continue;
            const odx = other.kinematics.x - v.kinematics.x;
            const odz = other.kinematics.z - v.kinematics.z;
            const forwardDot = odx * fx + odz * fz;
            const sideDot = Math.abs(odx * fz - odz * fx);
            if (forwardDot > 0 && forwardDot < 13 && sideDot < 2.2) {
              blocked = true;
              break;
            }
          }
        }

        const targetThrottle = blocked ? -1 : v.kinematics.speed < v.cruiseSpeed ? 0.65 : 0;
        const aiInput: VehicleDriveInput = {
          throttle: blocked && v.kinematics.speed <= 0.4 ? 0 : targetThrottle,
          steer: 0,
          handbrake: blocked && v.kinematics.speed < 2.5,
        };
        v.kinematics = stepVehicleKinematics(v.kinematics, aiInput, spec, dt);
        v.rig.brakeLightsMat.emissiveIntensity = (blocked ? 1.4 : 0.5) * this.headlightBoost;
        v.rig.headlightMat.emissiveIntensity = 1.0 * this.headlightBoost;

        // Keep autonomous traffic clustered around current neighborhood & off water
        const distFromFocus = Math.hypot(v.kinematics.x - focusX, v.kinematics.z - focusZ);
        if (distFromFocus > wrapRadius || v.kinematics.x > GAME_CONFIG.world.oceanCoastlineX - 8) {
          this.recycleTrafficVehicle(v, focusX, focusZ);
        }
      } else {
        // Unoccupied parked vehicle gently coasts to stop if bumped
        if (Math.abs(v.kinematics.speed) > 0.05 || Math.hypot(v.kinematics.vx, v.kinematics.vz) > 0.05) {
          v.kinematics = stepVehicleKinematics(
            v.kinematics,
            { throttle: 0, steer: 0, handbrake: true },
            spec,
            dt,
          );
          const colliders = world.getNearbyColliders(v.kinematics.x, v.kinematics.z);
          const col = resolveVehicleBuildingCollision(
            v.kinematics.x,
            v.kinematics.z,
            v.kinematics.yaw,
            spec.width,
            spec.length,
            v.kinematics.vx,
            v.kinematics.vz,
            colliders,
          );
          v.kinematics.x = col.x;
          v.kinematics.z = col.z;
          v.kinematics.vx = col.vx;
          v.kinematics.vz = col.vz;
        }
        v.rig.brakeLightsMat.emissiveIntensity = 0.28 * this.headlightBoost;
        v.rig.headlightMat.emissiveIntensity = (this.headlightBoost > 1.2 ? 0.9 : 0.4) * this.headlightBoost;
      }
    }

    // Simple elastic vehicle-to-vehicle bump resolution
    for (let i = 0; i < this.vehicles.length; i++) {
      const a = this.vehicles[i];
      if (!a.rig.root.visible) continue;
      for (let j = i + 1; j < this.vehicles.length; j++) {
        const b = this.vehicles[j];
        if (!b.rig.root.visible) continue;
        const dx = b.kinematics.x - a.kinematics.x;
        const dz = b.kinematics.z - a.kinematics.z;
        const minSep = 3.1;
        const distSq = dx * dx + dz * dz;
        if (distSq > 1e-5 && distSq < minSep * minSep) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = (minSep - dist) * 0.5;
          a.kinematics.x -= nx * overlap;
          a.kinematics.z -= nz * overlap;
          b.kinematics.x += nx * overlap;
          b.kinematics.z += nz * overlap;

          const rvx = b.kinematics.vx - a.kinematics.vx;
          const rvz = b.kinematics.vz - a.kinematics.vz;
          const vn = rvx * nx + rvz * nz;
          if (vn < 0) {
            const imp = -vn * 0.65;
            a.kinematics.vx -= nx * imp;
            a.kinematics.vz -= nz * imp;
            b.kinematics.vx += nx * imp;
            b.kinematics.vz += nz * imp;
          }
        }
      }
    }

    // Sync Three.js transforms & wheel articulation
    for (const v of this.vehicles) {
      if (!v.rig.root.visible) continue;
      const floorY = world.getFloorHeightAt(v.kinematics.x, v.kinematics.z);
      v.rig.root.position.set(v.kinematics.x, floorY, v.kinematics.z);
      v.rig.root.rotation.y = v.kinematics.yaw;
      v.rig.steerFL.rotation.y = v.kinematics.steerAngle;
      v.rig.steerFR.rotation.y = v.kinematics.steerAngle;
      v.rig.wheelFL.rotation.x = v.kinematics.wheelSpin;
      v.rig.wheelFR.rotation.x = v.kinematics.wheelSpin;
      v.rig.wheelRL.rotation.x = v.kinematics.wheelSpin;
      v.rig.wheelRR.rotation.x = v.kinematics.wheelSpin;
    }

    // Update forward headlight SpotLight on player-driven car at night/rain
    if (this.playerHeadlightSpot) {
      const active = this.getActiveVehicle();
      if (active && this.headlightBoost > 1.2) {
        const fx = Math.sin(active.kinematics.yaw);
        const fz = Math.cos(active.kinematics.yaw);
        const y = active.rig.root.position.y + 0.85;
        this.playerHeadlightSpot.intensity = 6.5;
        this.playerHeadlightSpot.position.set(active.kinematics.x + fx * 2.1, y, active.kinematics.z + fz * 2.1);
        this.playerHeadlightSpot.target.position.set(active.kinematics.x + fx * 18, y - 0.8, active.kinematics.z + fz * 18);
      } else {
        this.playerHeadlightSpot.intensity = 0;
      }
    }
  }

  public setLightingState(isNight: boolean, isRain: boolean): void {
    this.headlightBoost = isNight ? 2.1 : isRain ? 1.45 : 0.9;
  }

  private recycleTrafficVehicle(v: VehicleEntity, focusX: number, focusZ: number): void {
    const block = GAME_CONFIG.world.blockSizeMeters;
    const baseRoadX = Math.round((focusX - 60) / block) * block + 60;
    const baseRoadZ = Math.round((focusZ - 60) / block) * block + 60;

    if (v.laneAxis === 'z') {
      const candidateX = Math.min(GAME_CONFIG.world.oceanCoastlineX - 55, baseRoadX) + (v.laneDir === -1 ? 4.2 : -4.2);
      v.laneCoord = candidateX;
      v.kinematics.x = candidateX;
      v.kinematics.z = focusZ - v.laneDir * 210;
      v.kinematics.yaw = v.laneDir === 1 ? 0 : Math.PI;
    } else {
      v.laneCoord = baseRoadZ + (v.laneDir === 1 ? 4.2 : -4.2);
      v.kinematics.x = Math.min(GAME_CONFIG.world.oceanCoastlineX - 24, focusX - v.laneDir * 210);
      v.kinematics.z = v.laneCoord;
      v.kinematics.yaw = v.laneDir === 1 ? Math.PI * 0.5 : -Math.PI * 0.5;
    }
    v.kinematics.vx = Math.sin(v.kinematics.yaw) * v.cruiseSpeed * 0.6;
    v.kinematics.vz = Math.cos(v.kinematics.yaw) * v.cruiseSpeed * 0.6;
    v.kinematics.speed = v.cruiseSpeed * 0.6;
  }

  public getVehicleRadarMarkers(): VehicleRadarMarker[] {
    return this.vehicles
      .filter((v) => v.rig.root.visible)
      .map((v) => ({
        id: v.id,
        x: v.kinematics.x,
        z: v.kinematics.z,
        isPolice: v.archetype === 'police',
        isActive: v.id === this.activeVehicleId,
      }));
  }

  public applyQuality(quality: QualityLevel, isSoftwareGl: boolean): void {
    this.isSoftwareGl = isSoftwareGl;
    const preset = QUALITY_PRESETS[quality];
    const allowShadows = !isSoftwareGl && preset.shadowsEnabled;
    const rawCap = Math.round(GAME_CONFIG.vehicles.maxTrafficVehicles * preset.trafficDensity);
    const trafficCap = isSoftwareGl ? Math.min(5, rawCap) : Math.max(4, rawCap);

    let trafficSeen = 0;
    for (const v of this.vehicles) {
      if (v.isTraffic && v.id !== this.activeVehicleId) {
        trafficSeen++;
        v.rig.root.visible = trafficSeen <= trafficCap;
      } else {
        v.rig.root.visible = true;
      }
      for (const m of v.rig.meshes) {
        m.castShadow = allowShadows;
      }
      if (v.rig.lod.levels.length > 1) {
        v.rig.lod.levels[1].distance = preset.vehicleLodDistance;
      }
    }
  }

  public resetVehicles(world: CityWorld): void {
    this.activeVehicleId = null;
    for (const v of this.vehicles) {
      v.kinematics.vx = 0;
      v.kinematics.vz = 0;
      v.kinematics.speed = 0;
      v.rig.root.position.y = world.getFloorHeightAt(v.kinematics.x, v.kinematics.z);
    }
  }

  public dispose(): void {
    this.factory.dispose();
    this.vehicles = [];
    this.activeVehicleId = null;
  }
}
