import test from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_ARCHETYPES } from '../config/config';
import {
  computeExitPosition,
  findNearestEnterableVehicle,
  resolveVehicleBuildingCollision,
  stepVehicleKinematics,
  type VehicleKinematicsState,
} from './vehiclePhysicsMath';

const idleState: VehicleKinematicsState = {
  x: 0,
  z: 0,
  yaw: Math.PI, // Facing -Z
  vx: 0,
  vz: 0,
  speed: 0,
  steerAngle: 0,
  wheelSpin: 0,
};

test('stepVehicleKinematics accelerates forward and caps at topSpeed', () => {
  let state = { ...idleState };
  const coupe = VEHICLE_ARCHETYPES.coupe;

  for (let i = 0; i < 240; i++) {
    state = stepVehicleKinematics(state, { throttle: 1, steer: 0, handbrake: false }, coupe, 1 / 60);
  }

  assert.ok(state.z < -20, 'Vehicle facing -Z should travel along negative Z');
  assert.ok(state.speed <= coupe.topSpeed + 0.001, 'Speed should never exceed archetype topSpeed');
  assert.ok(state.speed > coupe.topSpeed * 0.85, 'Coupe should approach top speed after 4s');
});

test('stepVehicleKinematics steers vehicle heading smoothly when moving', () => {
  let state: VehicleKinematicsState = {
    ...idleState,
    vz: -15,
    speed: 15,
  };
  const sedan = VEHICLE_ARCHETYPES.sedan;

  for (let i = 0; i < 30; i++) {
    state = stepVehicleKinematics(state, { throttle: 1, steer: 1, handbrake: false }, sedan, 1 / 60);
  }

  assert.ok(state.yaw > Math.PI, 'Positive steer should turn yaw left');
  assert.ok(state.steerAngle > 0.1, 'Front wheel steerAngle should deflect');
  assert.ok(state.wheelSpin > 0, 'Wheel spin should advance while driving forward');
});

test('resolveVehicleBuildingCollision stops hull outside building collider', () => {
  const res = resolveVehicleBuildingCollision(
    9.2,
    0,
    Math.PI,
    2.0,
    4.5,
    12,
    0,
    [{ minX: 10, maxX: 30, minZ: -10, maxZ: 10, height: 20 }],
  );

  assert.equal(res.collided, true);
  assert.ok(res.x <= 9.0, 'Vehicle center should be pushed clear of minX=10 wall');
  assert.ok(res.vx <= 0, 'Inward positive X velocity should be damped/zeroed');
});

test('findNearestEnterableVehicle picks closest candidate within maxDistance', () => {
  const candidates = [
    { id: 'far', x: 12, z: 0 },
    { id: 'near', x: 2.5, z: 1.5 },
  ];
  const found = findNearestEnterableVehicle(0, 0, candidates, 4.6);
  assert.equal(found?.id, 'near');

  const none = findNearestEnterableVehicle(100, 100, candidates, 4.6);
  assert.equal(none, null);
});

test('computeExitPosition avoids building walls on driver side', () => {
  // Car at x=1.5 facing -Z (yaw=PI), so driver side (left) is -X, passenger side is +X
  // Put a building wall blocking x <= 0
  const pos = computeExitPosition(
    1.5,
    0,
    Math.PI,
    2.0,
    0.42,
    [{ minX: -20, maxX: 0.4, minZ: -10, maxZ: 10, height: 15 }],
  );
  assert.ok(pos.x > 2.2, `Should exit onto clear passenger side instead of wall (got x=${pos.x})`);
});
