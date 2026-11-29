import type { VehicleArchetypeConfig } from '../config/config';
import { resolveCircleRectCollisions, type RectCollider } from '../world/cityLayoutMath';

export interface VehicleKinematicsState {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  speed: number; // signed forward speed (m/s)
  steerAngle: number; // visual front wheel angle (rad)
  wheelSpin: number; // cumulative wheel rotation (rad)
}

export interface VehicleDriveInput {
  throttle: number; // -1..1 (forward/reverse)
  steer: number; // -1..1 (+1 = left, -1 = right)
  handbrake: boolean;
}

export function stepVehicleKinematics(
  state: VehicleKinematicsState,
  input: VehicleDriveInput,
  spec: VehicleArchetypeConfig,
  dt: number,
): VehicleKinematicsState {
  const clampedDt = Math.min(0.05, Math.max(0, dt));
  let { x, z, yaw, vx, vz, steerAngle, wheelSpin } = state;

  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);

  let forwardSpeed = vx * fx + vz * fz;
  let lateralSpeed = vx * rx + vz * rz;

  // Throttle / brake / reverse
  if (input.throttle > 0.05) {
    if (forwardSpeed < -0.5) {
      forwardSpeed += spec.brake * input.throttle * clampedDt;
    } else {
      forwardSpeed += spec.accel * input.throttle * clampedDt;
    }
  } else if (input.throttle < -0.05) {
    if (forwardSpeed > 0.5) {
      forwardSpeed += spec.brake * input.throttle * clampedDt;
    } else {
      forwardSpeed += spec.accel * 0.65 * input.throttle * clampedDt;
    }
  } else {
    // Rolling drag
    forwardSpeed *= Math.exp(-1.45 * clampedDt);
    if (Math.abs(forwardSpeed) < 0.05) forwardSpeed = 0;
  }

  if (input.handbrake) {
    forwardSpeed *= Math.exp(-3.4 * clampedDt);
  }

  forwardSpeed = Math.max(-spec.reverseSpeed, Math.min(spec.topSpeed, forwardSpeed));

  // Speed-dependent yaw steering
  const absSpeed = Math.abs(forwardSpeed);
  const steerAuthority = absSpeed < 0.25 ? 0 : Math.min(1, absSpeed / 6.5);
  const reverseFlip = forwardSpeed >= -0.1 ? 1 : -1;
  yaw += input.steer * spec.turnRate * steerAuthority * reverseFlip * clampedDt;

  // Recompute basis after yaw step
  const nfx = Math.sin(yaw);
  const nfz = Math.cos(yaw);
  const nrx = Math.cos(yaw);
  const nrz = -Math.sin(yaw);

  // Lateral grip (reduced while handbraking for controllable drift)
  const grip = input.handbrake ? Math.max(2.1, spec.lateralGrip * 0.28) : spec.lateralGrip;
  lateralSpeed *= Math.exp(-grip * clampedDt);

  vx = nfx * forwardSpeed + nrx * lateralSpeed;
  vz = nfz * forwardSpeed + nrz * lateralSpeed;

  x += vx * clampedDt;
  z += vz * clampedDt;

  const targetSteer = input.steer * 0.44;
  steerAngle += (targetSteer - steerAngle) * (1 - Math.exp(-12 * clampedDt));
  wheelSpin += (forwardSpeed * clampedDt) / 0.34;

  return {
    x,
    z,
    yaw,
    vx,
    vz,
    speed: forwardSpeed,
    steerAngle,
    wheelSpin,
  };
}

export function resolveVehicleBuildingCollision(
  x: number,
  z: number,
  yaw: number,
  width: number,
  length: number,
  vx: number,
  vz: number,
  colliders: readonly RectCollider[],
): { x: number; z: number; vx: number; vz: number; collided: boolean } {
  if (colliders.length === 0) {
    return { x, z, vx, vz, collided: false };
  }

  const radius = width * 0.52;
  const halfSpan = Math.max(0.4, length * 0.5 - radius);
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);

  let cx = x;
  let cz = z;
  let collided = false;

  // Front & rear capsule circles keep long vehicle bodies from snagging or clipping
  for (const sign of [1, -1]) {
    const circleX = cx + fx * halfSpan * sign;
    const circleZ = cz + fz * halfSpan * sign;
    const res = resolveCircleRectCollisions(circleX, circleZ, radius, colliders);
    if (res.collided) {
      collided = true;
      cx += res.x - circleX;
      cz += res.z - circleZ;
    }
  }

  let nextVx = vx;
  let nextVz = vz;
  if (collided) {
    const pushDx = cx - x;
    const pushDz = cz - z;
    const pushLen = Math.hypot(pushDx, pushDz);
    if (pushLen > 1e-5) {
      const nx = pushDx / pushLen;
      const nz = pushDz / pushLen;
      const vn = vx * nx + vz * nz;
      if (vn < 0) {
        // Remove inward velocity component + slight impact scrub
        nextVx = (vx - vn * nx) * 0.86;
        nextVz = (vz - vn * nz) * 0.86;
      }
    }
  }

  return { x: cx, z: cz, vx: nextVx, vz: nextVz, collided };
}

export interface EnterableVehicleCandidate {
  id: string;
  x: number;
  z: number;
}

export function findNearestEnterableVehicle<T extends EnterableVehicleCandidate>(
  playerX: number,
  playerZ: number,
  candidates: readonly T[],
  maxDistance: number,
): T | null {
  let best: T | null = null;
  let bestDistSq = maxDistance * maxDistance;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const dx = c.x - playerX;
    const dz = c.z - playerZ;
    const distSq = dx * dx + dz * dz;
    if (distSq <= bestDistSq) {
      bestDistSq = distSq;
      best = c;
    }
  }
  return best;
}

export function computeExitPosition(
  carX: number,
  carZ: number,
  carYaw: number,
  carWidth: number,
  playerRadius: number,
  colliders: readonly RectCollider[],
): { x: number; z: number } {
  const lx = Math.cos(carYaw);
  const lz = -Math.sin(carYaw);
  const fx = Math.sin(carYaw);
  const fz = Math.cos(carYaw);
  const sideOffset = carWidth * 0.5 + playerRadius + 0.65;

  const candidateOffsets: Array<[number, number]> = [
    [lx * sideOffset, lz * sideOffset], // Driver side
    [-lx * sideOffset, -lz * sideOffset], // Passenger side fallback
    [-fx * 3.1, -fz * 3.1], // Rear fallback
    [fx * 3.1, fz * 3.1], // Front fallback
  ];

  for (const [ox, oz] of candidateOffsets) {
    const tx = carX + ox;
    const tz = carZ + oz;
    const check = resolveCircleRectCollisions(tx, tz, playerRadius + 0.1, colliders);
    if (!check.collided) {
      return { x: tx, z: tz };
    }
  }

  const fallback = resolveCircleRectCollisions(
    carX + lx * sideOffset,
    carZ + lz * sideOffset,
    playerRadius,
    colliders,
  );
  return { x: fallback.x, z: fallback.z };
}
