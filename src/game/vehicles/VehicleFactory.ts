import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VEHICLE_ARCHETYPES, type VehicleArchetypeId } from '../config/config';
import type { AssetManager } from '../assets/AssetManager';

export interface VehicleVisualRig {
  root: THREE.Group;
  lod: THREE.LOD;
  steerFL: THREE.Group;
  steerFR: THREE.Group;
  wheelFL: THREE.Group;
  wheelFR: THREE.Group;
  wheelRL: THREE.Group;
  wheelRR: THREE.Group;
  brakeLightsMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  meshes: THREE.Mesh[];
}

interface ArchetypeGeometryTemplate {
  lod0Body: THREE.BufferGeometry;
  lod0Livery: THREE.BufferGeometry | null;
  lod0Trim: THREE.BufferGeometry;
  lod0Chrome: THREE.BufferGeometry;
  lod0Glass: THREE.BufferGeometry;
  lod0Interior: THREE.BufferGeometry;
  lod0Headlights: THREE.BufferGeometry;
  lod0Taillights: THREE.BufferGeometry;
  lod0RedBeacon: THREE.BufferGeometry | null;
  lod0BlueBeacon: THREE.BufferGeometry | null;
  lod1Silhouette: THREE.BufferGeometry;
  lod1Trim: THREE.BufferGeometry;
  tireGeo: THREE.BufferGeometry;
  rimGeo: THREE.BufferGeometry;
  caliperGeo: THREE.BufferGeometry;
  wheelRadius: number;
  axleFrontZ: number;
  axleRearZ: number;
  trackX: number;
}

function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!nonIndexed.attributes.normal) {
    nonIndexed.computeVertexNormals();
  }
  if (!nonIndexed.attributes.uv) {
    const count = nonIndexed.attributes.position.count;
    nonIndexed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep only position, normal, uv so mergeGeometries never mismatches attributes
  for (const key of Object.keys(nonIndexed.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      nonIndexed.deleteAttribute(key);
    }
  }
  return nonIndexed;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((g) => normalizeForMerge(g));
  parts.forEach((g) => g.dispose());
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());
  if (!merged) {
    return new THREE.BoxGeometry(0.1, 0.1, 0.1);
  }
  merged.computeBoundingSphere();
  return merged;
}

function place(
  geo: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.BufferGeometry {
  const g = geo.clone();
  if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function buildExtrudedSideProfile(
  pts: Array<[number, number]>,
  width: number,
  bevelThickness = 0.08,
  bevelSize = 0.06,
  curveSegments = 8,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const innerSpan = Math.max(0.12, width - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerSpan,
    bevelEnabled: bevelThickness > 0 && bevelSize > 0,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments,
  });
  // Extrude is in XY along +Z. Center depth on Z then rotate +90deg around Y so shape X -> +Z (car length)
  geo.translate(0, 0, -innerSpan * 0.5);
  geo.rotateY(-Math.PI / 2);
  // Wait: rotateY(-PI/2) maps (x, y, z) -> (-z, y, x). So shape X becomes +Z (forward)!
  geo.computeVertexNormals();
  return geo;
}

function createSculptedTireGeometry(radius: number, width: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const rInner = radius * 0.62;
  const rShoulder = radius * 0.94;
  const pts = [
    new THREE.Vector2(rInner, -hw * 0.86),
    new THREE.Vector2(rShoulder, -hw),
    new THREE.Vector2(radius, -hw * 0.72),
    new THREE.Vector2(radius, hw * 0.72),
    new THREE.Vector2(rShoulder, hw),
    new THREE.Vector2(rInner, hw * 0.86),
    new THREE.Vector2(rInner, -hw * 0.86),
  ];
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createSpokedAlloyRimGeometry(radius: number, width: number): THREE.BufferGeometry {
  const rimRadius = radius * 0.64;
  const parts: THREE.BufferGeometry[] = [];

  // Outer alloy barrel lip
  const barrel = new THREE.CylinderGeometry(rimRadius, rimRadius, width * 0.88, 18, 1, true);
  barrel.rotateZ(Math.PI / 2);
  parts.push(barrel);

  // Inner hub & center lug cap
  const hub = new THREE.CylinderGeometry(rimRadius * 0.34, rimRadius * 0.38, width * 0.96, 12);
  hub.rotateZ(Math.PI / 2);
  parts.push(hub);

  // 5 angled twin-spoke arms
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const spoke = new THREE.BoxGeometry(width * 0.16, rimRadius * 0.88, rimRadius * 0.17);
    spoke.translate(0, rimRadius * 0.48, 0);
    spoke.rotateX(angle);
    // Offset slightly toward outer face of wheel
    const outerFace = spoke.clone();
    outerFace.translate(width * 0.38, 0, 0);
    const innerFace = spoke.clone();
    innerFace.translate(-width * 0.38, 0, 0);
    spoke.dispose();
    parts.push(outerFace, innerFace);
  }

  return mergeParts(parts);
}

export class VehicleFactory {
  private templates = new Map<VehicleArchetypeId, ArchetypeGeometryTemplate>();
  private shadowGeo = new THREE.PlaneGeometry(1, 1);

  private trimMat: THREE.MeshStandardMaterial;
  private chromeMat: THREE.MeshStandardMaterial;
  private glassMat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  private interiorMat: THREE.MeshStandardMaterial;
  private tireMat: THREE.MeshStandardMaterial;
  private rimMat: THREE.MeshStandardMaterial;
  private caliperMat: THREE.MeshStandardMaterial;
  private whiteDoorMat: THREE.MeshStandardMaterial;
  private redBeaconMat: THREE.MeshStandardMaterial;
  private blueBeaconMat: THREE.MeshStandardMaterial;
  private shadowMat: THREE.MeshBasicMaterial | null = null;

  private disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    this.shadowGeo.rotateX(-Math.PI / 2);

    this.trimMat = new THREE.MeshStandardMaterial({
      color: 0x1b2028,
      roughness: 0.48,
      metalness: 0.35,
    });
    this.chromeMat = new THREE.MeshStandardMaterial({
      color: 0xdce2ea,
      roughness: 0.16,
      metalness: 0.92,
    });
    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x07111a,
      roughness: 0.06,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.74,
    });
    this.interiorMat = new THREE.MeshStandardMaterial({
      color: 0x242124,
      roughness: 0.82,
      metalness: 0.06,
    });
    this.tireMat = new THREE.MeshStandardMaterial({
      color: 0x15171b,
      roughness: 0.86,
      metalness: 0.04,
    });
    this.rimMat = new THREE.MeshStandardMaterial({
      color: 0xd6dce4,
      roughness: 0.2,
      metalness: 0.9,
    });
    this.caliperMat = new THREE.MeshStandardMaterial({
      color: 0xc82820,
      roughness: 0.35,
      metalness: 0.45,
    });
    this.whiteDoorMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.34,
      metalness: 0.2,
    });
    this.redBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.25,
      roughness: 0.18,
    });
    this.blueBeaconMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x3b82f6,
      emissiveIntensity: 1.25,
      roughness: 0.18,
    });

    this.disposables.push(
      this.shadowGeo,
      this.trimMat,
      this.chromeMat,
      this.glassMat,
      this.interiorMat,
      this.tireMat,
      this.rimMat,
      this.caliperMat,
      this.whiteDoorMat,
      this.redBeaconMat,
      this.blueBeaconMat,
    );
  }

  private getOrCreateTemplate(archetype: VehicleArchetypeId): ArchetypeGeometryTemplate {
    const existing = this.templates.get(archetype);
    if (existing) return existing;

    const spec = VEHICLE_ARCHETYPES[archetype];
    const w = spec.width;
    const l = spec.length;
    const hw = w * 0.5;
    const hl = l * 0.5;

    const wheelRadius = archetype === 'suv' ? 0.39 : archetype === 'van' ? 0.37 : 0.34;
    const tireWidth = archetype === 'coupe' ? 0.28 : 0.25;
    const axleFrontZ = l * 0.305;
    const axleRearZ = -l * 0.305;
    const trackX = hw - 0.045;

    const bodyParts: THREE.BufferGeometry[] = [];
    const liveryParts: THREE.BufferGeometry[] = [];
    const trimParts: THREE.BufferGeometry[] = [];
    const chromeParts: THREE.BufferGeometry[] = [];
    const glassParts: THREE.BufferGeometry[] = [];
    const interiorParts: THREE.BufferGeometry[] = [];
    const headParts: THREE.BufferGeometry[] = [];
    const tailParts: THREE.BufferGeometry[] = [];
    const redBeaconParts: THREE.BufferGeometry[] = [];
    const blueBeaconParts: THREE.BufferGeometry[] = [];

    const beltY = archetype === 'coupe' ? 0.86 : archetype === 'suv' ? 1.06 : archetype === 'van' ? 1.26 : 0.92;
    const hoodY = archetype === 'coupe' ? 0.72 : archetype === 'suv' ? 0.96 : archetype === 'van' ? 1.12 : 0.81;
    const roofY = archetype === 'coupe' ? 1.28 : archetype === 'suv' ? 1.72 : archetype === 'van' ? 2.12 : 1.42;
    const noseZ = hl;
    const tailZ = -hl;

    // 1. Sculpted Lower Body Shell (side profile with tapered nose, wheel well clearance, and fastback/sedan/suv deck)
    const lowerProfile: Array<[number, number]> =
      archetype === 'van'
        ? [
            [tailZ + 0.08, 0.36],
            [noseZ - 0.08, 0.34],
            [noseZ, 0.68],
            [noseZ - 0.14, hoodY],
            [noseZ - 0.65, beltY],
            [noseZ - 1.15, roofY - 0.06],
            [tailZ + 0.12, roofY],
            [tailZ, beltY],
          ]
        : [
            [tailZ + 0.1, 0.32],
            [noseZ - 0.1, 0.28],
            [noseZ + 0.04, 0.56],
            [noseZ - 0.08, hoodY],
            [axleFrontZ - 0.25, beltY],
            [tailZ + 0.18, beltY + 0.08],
            [tailZ - 0.03, beltY - 0.06],
            [tailZ + 0.04, 0.44],
          ];

    bodyParts.push(buildExtrudedSideProfile(lowerProfile, w - 0.08, 0.1, 0.07));

    // Sculpted Hood Power Dome & Side Shoulder Haunches
    if (archetype !== 'van') {
      const hoodLen = noseZ - axleFrontZ + 0.45;
      bodyParts.push(
        place(
          new THREE.BoxGeometry(w * 0.62, 0.08, hoodLen),
          0,
          hoodY + 0.02,
          axleFrontZ + hoodLen * 0.35 - 0.18,
          0.07,
          0,
          0,
        ),
      );
      // Rear fender haunches
      bodyParts.push(
        place(new THREE.BoxGeometry(w + 0.04, 0.14, 0.95), 0, beltY - 0.08, axleRearZ, 0, 0, 0),
        place(new THREE.BoxGeometry(w + 0.04, 0.14, 0.95), 0, beltY - 0.08, axleFrontZ, 0, 0, 0),
      );
    }

    // Wheel Arch Flares & Recessed Dark Wheel Wells
    for (const az of [axleFrontZ, axleRearZ]) {
      for (const side of [-1, 1]) {
        const arch = new THREE.TorusGeometry(wheelRadius + 0.08, 0.055, 8, 16, Math.PI);
        arch.rotateY(Math.PI / 2);
        trimParts.push(place(arch, side * (hw - 0.03), wheelRadius + 0.01, az));

        const well = new THREE.CylinderGeometry(wheelRadius + 0.065, wheelRadius + 0.065, 0.32, 14, 1, false, 0, Math.PI);
        well.rotateZ(Math.PI / 2);
        trimParts.push(place(well, side * (hw - 0.18), wheelRadius + 0.01, az));
      }
    }

    // 2. Sculpted Cabin Greenhouse + Pillars + Glass
    if (archetype !== 'van') {
      const windBaseZ = axleFrontZ - 0.25;
      const windTopZ = windBaseZ - (archetype === 'coupe' ? 0.95 : 0.74);
      const rearTopZ = archetype === 'suv' ? tailZ + 0.45 : tailZ + (archetype === 'coupe' ? 1.18 : 0.96);
      const rearBaseZ = archetype === 'suv' ? tailZ + 0.16 : tailZ + 0.38;

      // Painted roof cap
      const roofProfile: Array<[number, number]> = [
        [rearBaseZ, beltY + 0.04],
        [windBaseZ, beltY],
        [windTopZ, roofY],
        [rearTopZ, roofY],
      ];
      // Roof shell cap & C-pillar spine
      bodyParts.push(
        place(
          new THREE.BoxGeometry(w * 0.72, 0.09, windTopZ - rearTopZ + 0.16),
          0,
          roofY - 0.03,
          (windTopZ + rearTopZ) * 0.5,
        ),
      );
      // A-pillars & C-pillars
      const aLen = Math.hypot(windBaseZ - windTopZ, roofY - beltY);
      const aAngle = Math.atan2(roofY - beltY, windBaseZ - windTopZ);
      const cLen = Math.hypot(rearTopZ - rearBaseZ, roofY - beltY);
      const cAngle = Math.atan2(roofY - beltY, rearBaseZ - rearTopZ);

      for (const side of [-1, 1]) {
        bodyParts.push(
          place(
            new THREE.BoxGeometry(0.08, 0.08, aLen),
            side * (hw * 0.78),
            (beltY + roofY) * 0.5,
            (windBaseZ + windTopZ) * 0.5,
            aAngle,
            0,
            0,
          ),
          place(
            new THREE.BoxGeometry(0.11, 0.09, cLen),
            side * (hw * 0.78),
            (beltY + roofY) * 0.5,
            (rearTopZ + rearBaseZ) * 0.5,
            cAngle,
            0,
            0,
          ),
          // B-pillar
          place(
            new THREE.BoxGeometry(0.06, roofY - beltY, 0.11),
            side * (hw * 0.8),
            (beltY + roofY) * 0.5,
            (windTopZ + rearTopZ) * 0.45,
          ),
        );
      }

      // Tinted translucent glass volume slightly inset from pillars
      glassParts.push(buildExtrudedSideProfile(roofProfile, w * 0.76, 0.04, 0.03));

      // Interior Cabin: Dashboard, Steering Wheel, Twin Bucket Seats + Rear Bench
      interiorParts.push(
        place(new THREE.BoxGeometry(w * 0.7, 0.24, 0.42), 0, beltY - 0.08, windBaseZ - 0.22),
        place(new THREE.BoxGeometry(0.24, 0.22, 1.15), 0, beltY - 0.28, -0.05),
      );
      const sw = new THREE.TorusGeometry(0.15, 0.022, 8, 16);
      interiorParts.push(place(sw, 0.34, beltY + 0.06, windBaseZ - 0.42, -0.45, 0, 0));
      for (const sx of [-0.36, 0.36]) {
        interiorParts.push(
          place(new THREE.BoxGeometry(0.42, 0.46, 0.14), sx, beltY + 0.05, -0.18, -0.18, 0, 0),
          place(new THREE.BoxGeometry(0.22, 0.16, 0.11), sx, beltY + 0.33, -0.24, -0.12, 0, 0),
        );
      }
      if (archetype !== 'coupe') {
        interiorParts.push(
          place(new THREE.BoxGeometry(w * 0.68, 0.42, 0.16), 0, beltY + 0.04, rearBaseZ + 0.25, -0.15, 0, 0),
        );
      }

      // Police Cruiser specific livery & emergency lightbar
      if (archetype === 'police') {
        liveryParts.push(
          place(new THREE.BoxGeometry(w + 0.025, beltY - 0.42, l * 0.38), 0, (beltY + 0.34) * 0.5, 0.04),
          place(new THREE.BoxGeometry(w * 0.72, 0.1, (windTopZ - rearTopZ) * 0.9), 0, roofY - 0.025, (windTopZ + rearTopZ) * 0.5),
        );
        trimParts.push(place(new THREE.BoxGeometry(1.18, 0.08, 0.26), 0, roofY + 0.04, (windTopZ + rearTopZ) * 0.5 + 0.05));
        redBeaconParts.push(place(new THREE.BoxGeometry(0.48, 0.09, 0.22), -0.34, roofY + 0.1, (windTopZ + rearTopZ) * 0.5 + 0.05));
        blueBeaconParts.push(place(new THREE.BoxGeometry(0.48, 0.09, 0.22), 0.34, roofY + 0.1, (windTopZ + rearTopZ) * 0.5 + 0.05));
      }

      // Coupe GT rear wing spoiler
      if (archetype === 'coupe') {
        trimParts.push(
          place(new THREE.BoxGeometry(w * 0.88, 0.05, 0.24), 0, beltY + 0.24, tailZ + 0.24, -0.1, 0, 0),
          place(new THREE.BoxGeometry(0.06, 0.18, 0.14), -w * 0.28, beltY + 0.13, tailZ + 0.24),
          place(new THREE.BoxGeometry(0.06, 0.18, 0.14), w * 0.28, beltY + 0.13, tailZ + 0.24),
        );
      }

      // SUV roof rails
      if (archetype === 'suv') {
        for (const side of [-1, 1]) {
          trimParts.push(
            place(new THREE.BoxGeometry(0.06, 0.06, windTopZ - rearTopZ - 0.2), side * (w * 0.33), roofY + 0.05, (windTopZ + rearTopZ) * 0.5),
          );
        }
      }
    } else {
      // Van cab windshield + side cab windows + interior dash/seats
      glassParts.push(
        place(new THREE.BoxGeometry(w * 0.84, 0.52, 0.08), 0, hoodY + 0.38, noseZ - 0.38, -0.45, 0, 0),
        place(new THREE.BoxGeometry(w * 0.96, 0.44, 0.72), 0, hoodY + 0.36, noseZ - 0.9, 0, 0, 0),
      );
      interiorParts.push(
        place(new THREE.BoxGeometry(w * 0.74, 0.26, 0.4), 0, hoodY + 0.08, noseZ - 0.55),
        place(new THREE.BoxGeometry(0.42, 0.46, 0.14), -0.38, hoodY + 0.16, noseZ - 1.05),
        place(new THREE.BoxGeometry(0.42, 0.46, 0.14), 0.38, hoodY + 0.16, noseZ - 1.05),
      );
    }

    // 3. Sculpted Bumpers, Grille, Side Skirts, Door Handles, Side Mirrors, Dual Exhaust
    trimParts.push(
      // Front chin splitter & integrated bumper
      place(new THREE.BoxGeometry(w - 0.04, 0.14, 0.14), 0, 0.31, noseZ + 0.05),
      // Rear sculpted lower diffuser & bumper valance
      place(new THREE.BoxGeometry(w - 0.06, 0.16, 0.14), 0, 0.31, tailZ - 0.05),
      // Rear license plate black surround & rear glass perimeter bezel
      place(new THREE.BoxGeometry(0.46, 0.18, 0.04), 0, 0.52, tailZ - 0.075),
      // Recessed front grille mesh
      place(new THREE.BoxGeometry(w * 0.54, 0.2, 0.08), 0, 0.54, noseZ + 0.07),
      // Rocker side skirts
      place(new THREE.BoxGeometry(0.08, 0.12, axleFrontZ - axleRearZ - wheelRadius * 1.9), -hw - 0.01, 0.28, 0),
      place(new THREE.BoxGeometry(0.08, 0.12, axleFrontZ - axleRearZ - wheelRadius * 1.9), hw + 0.01, 0.28, 0),
    );

    // Chrome grille surround, door handles, dual exhaust pipes, rear badge
    chromeParts.push(
      place(new THREE.BoxGeometry(w * 0.58, 0.035, 0.09), 0, 0.65, noseZ + 0.075),
      place(new THREE.BoxGeometry(w * 0.58, 0.035, 0.09), 0, 0.43, noseZ + 0.075),
      place(new THREE.BoxGeometry(0.32, 0.08, 0.03), 0, 0.52, tailZ - 0.088),
      // Door handles
      place(new THREE.BoxGeometry(0.05, 0.045, 0.18), -hw - 0.01, beltY - 0.14, 0.08),
      place(new THREE.BoxGeometry(0.05, 0.045, 0.18), hw + 0.01, beltY - 0.14, 0.08),
      // Exhaust pipes
      place(new THREE.CylinderGeometry(0.052, 0.052, 0.18, 10), -0.46, 0.28, tailZ - 0.08, Math.PI / 2),
      place(new THREE.CylinderGeometry(0.052, 0.052, 0.18, 10), 0.46, 0.28, tailZ - 0.08, Math.PI / 2),
    );

    // Side mirrors
    const mirrorZ = axleFrontZ - 0.38;
    for (const side of [-1, 1]) {
      trimParts.push(place(new THREE.BoxGeometry(0.14, 0.05, 0.06), side * (hw + 0.04), beltY + 0.04, mirrorZ));
      bodyParts.push(place(new THREE.BoxGeometry(0.18, 0.1, 0.13), side * (hw + 0.1), beltY + 0.07, mirrorZ));
    }

    // 4. Headlights (+Z) & Taillights (-Z) proud of extruded shell bevel
    const lightY = hoodY - 0.11;
    headParts.push(
      place(new THREE.BoxGeometry(0.34, 0.11, 0.08), -w * 0.34, lightY, noseZ + 0.075),
      place(new THREE.BoxGeometry(0.34, 0.11, 0.08), w * 0.34, lightY, noseZ + 0.075),
    );
    const tailY = beltY - 0.1;
    tailParts.push(
      place(new THREE.BoxGeometry(0.42, 0.12, 0.07), -w * 0.32, tailY, tailZ - 0.082),
      place(new THREE.BoxGeometry(0.42, 0.12, 0.07), w * 0.32, tailY, tailZ - 0.082),
      place(new THREE.BoxGeometry(w * 0.58, 0.036, 0.05), 0, tailY + 0.015, tailZ - 0.084),
    );

    // 5. Brake Caliper geometry (fixed to axle knuckle, does not spin)
    const caliperGeo = place(new THREE.BoxGeometry(0.08, 0.18, 0.12), 0, 0.08, -wheelRadius * 0.35);

    // 6. LOD1 Simplified distant silhouette
    const lod1Body = mergeParts([
      buildExtrudedSideProfile(lowerProfile, w - 0.08, 0.06, 0.04, 4),
      place(new THREE.BoxGeometry(w * 0.78, Math.max(0.3, roofY - beltY), l * 0.48), 0, (beltY + roofY) * 0.5, -0.12),
    ]);
    const lod1Trim = mergeParts([
      place(new THREE.BoxGeometry(w + 0.04, 0.16, 0.2), 0, 0.34, noseZ),
      place(new THREE.BoxGeometry(w + 0.04, 0.16, 0.2), 0, 0.36, tailZ),
    ]);

    const template: ArchetypeGeometryTemplate = {
      lod0Body: mergeParts(bodyParts),
      lod0Livery: liveryParts.length > 0 ? mergeParts(liveryParts) : null,
      lod0Trim: mergeParts(trimParts),
      lod0Chrome: mergeParts(chromeParts),
      lod0Glass: mergeParts(glassParts),
      lod0Interior: mergeParts(interiorParts),
      lod0Headlights: mergeParts(headParts),
      lod0Taillights: mergeParts(tailParts),
      lod0RedBeacon: redBeaconParts.length > 0 ? mergeParts(redBeaconParts) : null,
      lod0BlueBeacon: blueBeaconParts.length > 0 ? mergeParts(blueBeaconParts) : null,
      lod1Silhouette: lod1Body,
      lod1Trim,
      tireGeo: createSculptedTireGeometry(wheelRadius, tireWidth),
      rimGeo: createSpokedAlloyRimGeometry(wheelRadius, tireWidth),
      caliperGeo,
      wheelRadius,
      axleFrontZ,
      axleRearZ,
      trackX,
    };

    this.templates.set(archetype, template);
    this.disposables.push(
      template.lod0Body,
      template.lod0Trim,
      template.lod0Chrome,
      template.lod0Glass,
      template.lod0Interior,
      template.lod0Headlights,
      template.lod0Taillights,
      template.lod1Silhouette,
      template.lod1Trim,
      template.tireGeo,
      template.rimGeo,
      template.caliperGeo,
    );
    if (template.lod0Livery) this.disposables.push(template.lod0Livery);
    if (template.lod0RedBeacon) this.disposables.push(template.lod0RedBeacon);
    if (template.lod0BlueBeacon) this.disposables.push(template.lod0BlueBeacon);

    return template;
  }

  public async createVehicleRig(
    archetype: VehicleArchetypeId,
    paintHex: number,
    assetManager: AssetManager,
    isSoftwareGl: boolean,
    lodDistance = 64,
  ): Promise<VehicleVisualRig> {
    if (!this.shadowMat) {
      this.shadowMat = new THREE.MeshBasicMaterial({
        map: assetManager.getContactShadowTexture(),
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      });
      this.disposables.push(this.shadowMat);
    }

    const spec = VEHICLE_ARCHETYPES[archetype];
    const loaded = await assetManager.loadModel(`vehicle_${archetype}`, () => new THREE.Group());

    // Adapt real external GLB/Gltf if provided in public/models/vehicle_<archetype>.*
    if (!loaded.isFallback) {
      const model = loaded.group;

      // --- Normalize: uniform scale to archetype length, recenter footprint, ground at y=0 ---
      const norm = new THREE.Group();
      norm.name = 'VehicleGLBNormalized';
      norm.add(model);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const horizontalLen = Math.max(size.x, size.z);
      if (horizontalLen > 0.001) {
        const s = spec.length / horizontalLen;
        norm.scale.setScalar(s);
      }
      const center = box.getCenter(new THREE.Vector3());
      norm.position.set(-center.x * norm.scale.x, -box.min.y * norm.scale.y, -center.z * norm.scale.z);

      // --- Wheel steer/spin pivots ---
      // GLB wheel nodes (e.g. WheelFrontL) are transform nodes whose origin is the wheel
      // centre. We re-parent each under a steer pivot (yaw) -> spin group (roll) so the
      // existing VehicleManager articulation keeps working.
      const findWheelNode = (names: string[]): THREE.Object3D | null => {
        for (const n of names) {
          const obj = model.getObjectByName(n);
          if (obj) return obj;
        }
        return null;
      };
      const buildWheelPivot = (
        names: string[],
      ): { steer: THREE.Group; spin: THREE.Group } | null => {
        const w = findWheelNode(names);
        if (!w || !w.parent) return null;
        const pivot = new THREE.Group();
        pivot.position.copy(w.position); // wheel centre in parent space
        // GLB node parents can carry baked axis-conversion rotations (e.g. a -90 deg
        // X on the model root). Align pivot +Y with the vehicle's up axis so that
        // steerFL.rotation.y yaws the wheel instead of tumbling it, and so the
        // child spin group's local X stays on the lateral roll axis.
        w.parent.updateWorldMatrix(true, false);
        const parentQuat = new THREE.Quaternion();
        w.parent.getWorldQuaternion(parentQuat).invert();
        const upInParent = new THREE.Vector3(0, 1, 0).applyQuaternion(parentQuat);
        pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), upInParent.normalize());
        w.parent.add(pivot);
        pivot.attach(w); // preserve world transform; pivot sits at wheel centre
        const spin = new THREE.Group();
        pivot.add(spin);
        spin.attach(w); // spin.rotation.x rolls the wheel about the lateral axis
        return { steer: pivot, spin };
      };

      const fl = buildWheelPivot(['WheelFrontL', 'wheel_FL', 'Wheel_FL']);
      const fr = buildWheelPivot(['WheelFrontR', 'wheel_FR', 'Wheel_FR']);
      const rl = buildWheelPivot(['WheelRearL', 'wheel_RL', 'Wheel_RL']);
      const rr = buildWheelPivot(['WheelRearR', 'wheel_RR', 'Wheel_RR']);
      const dummyGroup = new THREE.Group();

      // --- Collect meshes; identify brake / headlight emissive materials ---
      const meshes: THREE.Mesh[] = [];
      const materialCloneCache = new Map<THREE.Material, THREE.Material>();
      let brakeLightsMat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | null = null;
      let headlightMat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | null = null;

      const cloneMaterialFor = <T extends THREE.Material>(src: T): T => {
        let cloned = materialCloneCache.get(src);
        if (!cloned) {
          cloned = src.clone();
          materialCloneCache.set(src, cloned);
        }
        return cloned as T;
      };

      model.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const name = `${mesh.name} ${(mesh.material as THREE.Material)?.name ?? ''}`.toLowerCase();
        const isGlass = /glass|window|windshield|gasket/.test(name);
        if (!isGlass) {
          meshes.push(mesh);
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        let changed = false;
        const next = mats.map((m) => {
          if (!m) return m;
          const mName = (m.name || '').toLowerCase();
          const meshName = (mesh.name || '').toLowerCase();
          const tag = `${meshName} ${mName}`;
          if (/brakelight|brake light|taillight|tail light/.test(tag)) {
            const c = cloneMaterialFor(m);
            if (!brakeLightsMat && (c as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
              brakeLightsMat = c as THREE.MeshStandardMaterial;
            }
            changed = true;
            return c;
          }
          if (/headlight|head light|signallight|signal light|turnsignal|indicator/.test(tag)) {
            const c = cloneMaterialFor(m);
            if (!headlightMat && (c as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
              headlightMat = c as THREE.MeshStandardMaterial;
            }
            changed = true;
            return c;
          }
          return m;
        });
        if (changed) {
          mesh.material = Array.isArray(mesh.material) ? next : next[0];
        }
      });

      // Tint paint materials toward the archetype colour variant.
      // GLB materials are shared across clones via the AssetManager cache, so clone
      // per rig before mutating.
      const paintColor = new THREE.Color(paintHex);
      model.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const isArr = Array.isArray(mesh.material);
        const mats = isArr ? (mesh.material as THREE.Material[]) : [mesh.material as THREE.Material];
        let changed = false;
        const next = mats.map((m) => {
          if (m && /^\s*paint/i.test(m.name || '')) {
            const c = cloneMaterialFor(m);
            const std = c as THREE.MeshStandardMaterial;
            if (std.isMeshStandardMaterial && std.color) {
              std.color.copy(paintColor);
            }
            changed = true;
            return c;
          }
          return m;
        });
        if (changed) {
          mesh.material = isArr ? next : next[0];
        }
      });

      for (const c of materialCloneCache.values()) {
        this.disposables.push(c);
      }

      if (!brakeLightsMat) {
        brakeLightsMat = new THREE.MeshStandardMaterial({
          color: 0xb91c1c,
          emissive: 0xdc2626,
          emissiveIntensity: 0.5,
        });
        this.disposables.push(brakeLightsMat);
      }
      if (!headlightMat) {
        headlightMat = new THREE.MeshStandardMaterial({
          color: 0xfff8e6,
          emissive: 0xffe4ad,
          emissiveIntensity: 0.9,
        });
        this.disposables.push(headlightMat);
      }

      // --- LOD: detailed GLB near, procedural silhouette far ---
      const lod = new THREE.LOD();
      lod.addLevel(norm, 0);

      const tpl = this.getOrCreateTemplate(archetype);
      const lod1Group = new THREE.Group();
      const lodPaintMat = isSoftwareGl
        ? new THREE.MeshStandardMaterial({ color: paintHex, roughness: 0.4, metalness: 0.3 })
        : new THREE.MeshStandardMaterial({ color: paintHex, roughness: 0.35, metalness: 0.4 });
      this.disposables.push(lodPaintMat);
      const lod1Body = new THREE.Mesh(tpl.lod1Silhouette, lodPaintMat);
      const lod1TrimMesh = new THREE.Mesh(tpl.lod1Trim, this.trimMat);
      lod1Group.add(lod1Body, lod1TrimMesh);
      for (const [wx, wz] of [
        [tpl.trackX, tpl.axleFrontZ],
        [-tpl.trackX, tpl.axleFrontZ],
        [tpl.trackX, tpl.axleRearZ],
        [-tpl.trackX, tpl.axleRearZ],
      ]) {
        const wMesh = new THREE.Mesh(tpl.tireGeo, this.tireMat);
        wMesh.position.set(wx, tpl.wheelRadius, wz);
        lod1Group.add(wMesh);
      }
      lod.addLevel(lod1Group, lodDistance);

      const container = new THREE.Group();
      container.add(lod);

      // Grounded contact shadow beneath chassis
      const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat!);
      shadow.scale.set(spec.width * 1.48, 1, spec.length * 1.24);
      shadow.position.set(0, 0.024, 0);
      container.add(shadow);

      return {
        root: container,
        lod,
        steerFL: fl?.steer ?? dummyGroup,
        steerFR: fr?.steer ?? dummyGroup,
        wheelFL: fl?.spin ?? dummyGroup,
        wheelFR: fr?.spin ?? dummyGroup,
        wheelRL: rl?.spin ?? dummyGroup,
        wheelRR: rr?.spin ?? dummyGroup,
        brakeLightsMat: brakeLightsMat as THREE.MeshStandardMaterial,
        headlightMat: headlightMat as THREE.MeshStandardMaterial,
        meshes,
      };
    }

    const tpl = this.getOrCreateTemplate(archetype);
    const root = new THREE.Group();
    const lod = new THREE.LOD();
    root.add(lod);

    const lod0Group = new THREE.Group();
    const lod1Group = new THREE.Group();
    const meshes: THREE.Mesh[] = [];

    const paintMat = isSoftwareGl
      ? new THREE.MeshStandardMaterial({ color: paintHex, roughness: 0.24, metalness: 0.45 })
      : new THREE.MeshPhysicalMaterial({
          color: paintHex,
          roughness: 0.18,
          metalness: 0.48,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
        });
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e8,
      emissive: 0xffe5b0,
      emissiveIntensity: 1.05,
      roughness: 0.15,
    });
    const brakeLightsMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0xef2323,
      emissiveIntensity: 0.55,
      roughness: 0.22,
    });
    this.disposables.push(paintMat, headlightMat, brakeLightsMat);

    const addPart = (target: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, castShadow = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      target.add(m);
      meshes.push(m);
      return m;
    };

    // LOD 0: Sculpted body, livery, trim, chrome, glass, interior, lights
    addPart(lod0Group, tpl.lod0Body, paintMat, true);
    if (tpl.lod0Livery) addPart(lod0Group, tpl.lod0Livery, this.whiteDoorMat, true);
    addPart(lod0Group, tpl.lod0Trim, this.trimMat, true);
    addPart(lod0Group, tpl.lod0Chrome, this.chromeMat, false);
    addPart(lod0Group, tpl.lod0Glass, this.glassMat, false);
    addPart(lod0Group, tpl.lod0Interior, this.interiorMat, false);
    addPart(lod0Group, tpl.lod0Headlights, headlightMat, false);
    addPart(lod0Group, tpl.lod0Taillights, brakeLightsMat, false);
    if (tpl.lod0RedBeacon) addPart(lod0Group, tpl.lod0RedBeacon, this.redBeaconMat, false);
    if (tpl.lod0BlueBeacon) addPart(lod0Group, tpl.lod0BlueBeacon, this.blueBeaconMat, false);

    // LOD 0 Wheels: Named wheel_FL/FR/RL/RR nodes with contoured tires, 5-spoke alloys & calipers
    const buildWheel = (name: string, x: number, z: number, isLeft: boolean) => {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(x, tpl.wheelRadius, z);
      const caliper = new THREE.Mesh(tpl.caliperGeo, this.caliperMat);
      caliper.position.x = isLeft ? 0.04 : -0.04;
      steerPivot.add(caliper);

      const spinGroup = new THREE.Group();
      spinGroup.name = name;
      const tire = new THREE.Mesh(tpl.tireGeo, this.tireMat);
      tire.castShadow = true;
      const rim = new THREE.Mesh(tpl.rimGeo, this.rimMat);
      if (!isLeft) rim.rotation.y = Math.PI;
      spinGroup.add(tire, rim);
      steerPivot.add(spinGroup);
      lod0Group.add(steerPivot);
      meshes.push(tire, rim);
      return { steerPivot, spinGroup };
    };

    const fl = buildWheel('wheel_FL', tpl.trackX, tpl.axleFrontZ, true);
    const fr = buildWheel('wheel_FR', -tpl.trackX, tpl.axleFrontZ, false);
    const rl = buildWheel('wheel_RL', tpl.trackX, tpl.axleRearZ, true);
    const rr = buildWheel('wheel_RR', -tpl.trackX, tpl.axleRearZ, false);

    // LOD 1: Distant lightweight sculpted silhouette + simple tires
    addPart(lod1Group, tpl.lod1Silhouette, paintMat, false);
    addPart(lod1Group, tpl.lod1Trim, this.trimMat, false);
    for (const [wx, wz] of [
      [tpl.trackX, tpl.axleFrontZ],
      [-tpl.trackX, tpl.axleFrontZ],
      [tpl.trackX, tpl.axleRearZ],
      [-tpl.trackX, tpl.axleRearZ],
    ]) {
      const wMesh = new THREE.Mesh(tpl.tireGeo, this.tireMat);
      wMesh.position.set(wx, tpl.wheelRadius, wz);
      lod1Group.add(wMesh);
    }

    lod.addLevel(lod0Group, 0);
    lod.addLevel(lod1Group, lodDistance);

    // Grounded contact shadow beneath car chassis
    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.scale.set(spec.width * 1.48, 1, spec.length * 1.24);
    shadow.position.set(0, 0.024, 0);
    root.add(shadow);

    return {
      root,
      lod,
      steerFL: fl.steerPivot,
      steerFR: fr.steerPivot,
      wheelFL: fl.spinGroup,
      wheelFR: fr.spinGroup,
      wheelRL: rl.spinGroup,
      wheelRR: rr.spinGroup,
      brakeLightsMat,
      headlightMat,
      meshes,
    };
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
    this.templates.clear();
  }
}
