import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildingToCollider,
  clampCameraOutsideColliders,
  generateBlockPlan,
  getActiveChunkCoords,
  getDistrictForBlock,
  resolveCircleRectCollisions,
  worldToChunkCoords,
} from './cityLayoutMath';
import { GAME_CONFIG } from '../config/config';

test('generateBlockPlan is deterministic and leaves player spawn open', () => {
  const planA = generateBlockPlan(0, 0);
  const planB = generateBlockPlan(0, 0);
  assert.deepEqual(planA, planB);
  assert.equal(planA.district, 'downtown');

  const colliders = planA.buildings.map(buildingToCollider);
  const spawn = GAME_CONFIG.player.spawnPosition;
  const resolved = resolveCircleRectCollisions(spawn.x, spawn.z, GAME_CONFIG.player.collisionRadius, colliders);
  assert.equal(resolved.collided, false);
});

test('city spans >= 2km x 2km with all three districts', () => {
  assert.ok(GAME_CONFIG.world.cityHalfExtentMeters * 2 >= 2000);
  assert.equal(getDistrictForBlock(0, 0), 'downtown');
  assert.equal(getDistrictForBlock(-4, 0), 'suburbs');
  assert.equal(getDistrictForBlock(3, 1), 'docks');
});

test('getActiveChunkCoords streams bounded neighborhood around player', () => {
  const chunks = getActiveChunkCoords(0, 0, 2);
  assert.equal(chunks.length, 25);
  assert.deepEqual(worldToChunkCoords(122, -118), { cx: 1, cz: -1 });
});

test('resolveCircleRectCollisions pushes player smoothly out of building walls', () => {
  const colliders = [{ minX: 10, maxX: 20, minZ: 10, maxZ: 20, height: 15 }];
  const res = resolveCircleRectCollisions(9.8, 15, 0.5, colliders);
  assert.equal(res.collided, true);
  assert.ok(res.x <= 9.5 + 1e-6);
  assert.equal(res.z, 15);
});

test('clampCameraOutsideColliders pulls camera forward before entering wall', () => {
  const colliders = [{ minX: -5, maxX: 5, minZ: 4, maxZ: 14, height: 20 }];
  const clamped = clampCameraOutsideColliders(0, 1.5, 0, 0, 2.5, 10, colliders, 0.4);
  assert.ok(clamped.z <= 3.6 + 1e-4);
});
