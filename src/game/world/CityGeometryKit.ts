import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function prep(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'uv') {
      g.deleteAttribute(k);
    }
  }
  return g;
}

function mergeList(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepped = parts.map((p) => prep(p));
  parts.forEach((p) => p.dispose());
  const merged = mergeGeometries(prepped, false);
  prepped.forEach((p) => p.dispose());
  if (!merged) return new THREE.BoxGeometry(1, 1, 1);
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
): THREE.BufferGeometry {
  const g = geo.clone();
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

/**
 * Chamfered architectural tower shaft (unit 1x1x1 bounds so instance scale works directly).
 */
export function createChamferedBuildingGeometry(chamfer = 0.09): THREE.BufferGeometry {
  const h = 0.5;
  const c = chamfer;
  const s = new THREE.Shape();
  s.moveTo(-h + c, -h);
  s.lineTo(h - c, -h);
  s.lineTo(h, -h + c);
  s.lineTo(h, h - c);
  s.lineTo(h - c, h);
  s.lineTo(-h + c, h);
  s.lineTo(-h, h - c);
  s.lineTo(-h, -h + c);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 1,
    bevelEnabled: false,
    steps: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -0.5, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Beveled curb border ring around a block island (102m x 102m) with open center.
 */
export function createPerimeterCurbGeometry(outerSpan: number, curbWidth = 0.42, curbHeight = 0.2): THREE.BufferGeometry {
  const half = outerSpan * 0.5;
  const innerHalf = half - curbWidth;
  const parts: THREE.BufferGeometry[] = [
    place(new THREE.BoxGeometry(outerSpan, curbHeight, curbWidth), 0, curbHeight * 0.5, half - curbWidth * 0.5),
    place(new THREE.BoxGeometry(outerSpan, curbHeight, curbWidth), 0, curbHeight * 0.5, -half + curbWidth * 0.5),
    place(new THREE.BoxGeometry(curbWidth, curbHeight, innerHalf * 2), half - curbWidth * 0.5, curbHeight * 0.5, 0),
    place(new THREE.BoxGeometry(curbWidth, curbHeight, innerHalf * 2), -half + curbWidth * 0.5, curbHeight * 0.5, 0),
  ];
  return mergeList(parts);
}

/**
 * Multi-pane recessed window bay frame + stone sill (unit width = 1.0, height = 1.0, thin depth).
 */
export function createWindowBayFrameGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Top lintel & bottom projecting stone sill
    place(new THREE.BoxGeometry(1.04, 0.1, 0.24), 0, 0.5, 0.04),
    place(new THREE.BoxGeometry(1.08, 0.11, 0.3), 0, -0.5, 0.06),
    // Outer jambs + 3 vertical mullions creating 4 distinct window bays
    place(new THREE.BoxGeometry(0.06, 0.96, 0.2), -0.49, 0, 0.02),
    place(new THREE.BoxGeometry(0.05, 0.96, 0.16), -0.17, 0, 0.02),
    place(new THREE.BoxGeometry(0.05, 0.96, 0.16), 0.17, 0, 0.02),
    place(new THREE.BoxGeometry(0.06, 0.96, 0.2), 0.49, 0, 0.02),
    // Horizontal transom bar
    place(new THREE.BoxGeometry(0.98, 0.04, 0.14), 0, 0.15, 0.02),
  ];
  return mergeList(parts);
}

/**
 * Architectural balcony module (slab + corner stanchions + top guardrail, unit width 1.0, depth 1.0).
 */
export function createBalconyModuleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Concrete floor deck
    place(new THREE.BoxGeometry(1.0, 0.16, 1.0), 0, 0, 0),
    // Outer front guardrail & side rails
    place(new THREE.BoxGeometry(1.0, 0.06, 0.06), 0, 0.95, 0.46),
    place(new THREE.BoxGeometry(0.06, 0.06, 0.96), -0.47, 0.95, 0),
    place(new THREE.BoxGeometry(0.06, 0.06, 0.96), 0.47, 0.95, 0),
    // Mid rail & vertical balusters
    place(new THREE.BoxGeometry(0.96, 0.04, 0.04), 0, 0.52, 0.46),
    place(new THREE.BoxGeometry(0.05, 0.95, 0.05), -0.47, 0.48, 0.46),
    place(new THREE.BoxGeometry(0.05, 0.95, 0.05), -0.16, 0.48, 0.46),
    place(new THREE.BoxGeometry(0.05, 0.95, 0.05), 0.16, 0.48, 0.46),
    place(new THREE.BoxGeometry(0.05, 0.95, 0.05), 0.47, 0.48, 0.46),
  ];
  return mergeList(parts);
}

/**
 * Rooftop HVAC chiller / mechanical unit with fan shroud ring.
 */
export function createHvacUnitGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    place(new THREE.BoxGeometry(1.0, 0.65, 0.8), 0, 0.325, 0),
    place(new THREE.CylinderGeometry(0.24, 0.28, 0.16, 12), -0.22, 0.72, 0),
    place(new THREE.CylinderGeometry(0.24, 0.28, 0.16, 12), 0.22, 0.72, 0),
  ];
  return mergeList(parts);
}

/**
 * Hipped pitched roof (unit 1x1x1 bounds) for suburban residential architecture.
 */
export function createHippedRoofGeometry(): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(0.76, 1.0, 4, 1);
  geo.rotateY(Math.PI / 4);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Arched barrel-vault industrial warehouse roof (unit 1x1x1).
 */
export function createWarehouseBarrelRoofGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.quadraticCurveTo(0, 1.0, 0.5, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 8 });
  geo.translate(0, 0, -0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Multi-card layered foliage crown for broadleaf shade trees & street bushes.
 */
export function createFoliageCrownGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const card = new THREE.PlaneGeometry(1.45, 1.45);
  const offsets: Array<[number, number, number, number, number]> = [
    [0, 0.55, 0, 0.2, 0],
    [0, 0.55, 0, -0.2, Math.PI / 2],
    [0.42, 0.35, 0.28, 0.35, 0.7],
    [-0.42, 0.35, -0.25, -0.3, -0.6],
    [0.25, 0.72, -0.35, 0.45, 1.1],
    [-0.28, 0.7, 0.36, -0.4, 2.1],
    [0, 0.92, 0, Math.PI / 2.2, 0.4],
  ];
  for (const [x, y, z, rx, ry] of offsets) {
    parts.push(place(card, x, y, z, rx, ry, 0));
  }
  card.dispose();
  return mergeList(parts);
}

/**
 * Park bench with contoured backrest, seat slats, and cast-iron frame.
 */
export function createParkBenchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Seat & backrest slats
    place(new THREE.BoxGeometry(1.75, 0.07, 0.48), 0, 0.46, 0.04),
    place(new THREE.BoxGeometry(1.75, 0.36, 0.07), 0, 0.74, -0.18, -0.18, 0, 0),
    // Side legs & armrests
    place(new THREE.BoxGeometry(0.08, 0.46, 0.52), -0.76, 0.23, 0.02),
    place(new THREE.BoxGeometry(0.08, 0.46, 0.52), 0.76, 0.23, 0.02),
    place(new THREE.BoxGeometry(0.08, 0.24, 0.44), -0.76, 0.58, 0.0),
    place(new THREE.BoxGeometry(0.08, 0.24, 0.44), 0.76, 0.58, 0.0),
  ];
  return mergeList(parts);
}

/**
 * Intersection traffic light mast arm & signal housing.
 */
export function createTrafficSignalMastGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    place(new THREE.CylinderGeometry(0.11, 0.16, 6.2, 8), 0, 3.1, 0),
    place(new THREE.CylinderGeometry(0.07, 0.09, 5.4, 8), 2.6, 5.95, 0, 0, 0, Math.PI / 2),
    place(new THREE.BoxGeometry(0.38, 1.05, 0.32), 2.4, 5.45, 0),
    place(new THREE.BoxGeometry(0.38, 1.05, 0.32), 4.4, 5.45, 0),
  ];
  return mergeList(parts);
}

/**
 * Sagging catenary utility power cable segment spanning 30m along X.
 */
export function createCatenaryCableGeometry(span = 30): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-span * 0.5, 0, 0),
    new THREE.Vector3(-span * 0.25, -0.58, 0),
    new THREE.Vector3(0, -0.82, 0),
    new THREE.Vector3(span * 0.25, -0.58, 0),
    new THREE.Vector3(span * 0.5, 0, 0),
  ]);
  return new THREE.TubeGeometry(curve, 12, 0.028, 5, false);
}
