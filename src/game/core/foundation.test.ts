import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampDeltaTime,
  computeNextResolutionScale,
  getClampedPixelRatio,
  shouldEmitUISnapshot,
  stepFixedAccumulator,
} from './foundationMath';
import { getManifestEntry, listStageAssets } from '../assets/AssetManifest';

test('clampDeltaTime clamps negative, NaN, and large tab-switch deltas', () => {
  assert.equal(clampDeltaTime(-0.2), 0);
  assert.equal(clampDeltaTime(Number.NaN), 0);
  assert.equal(clampDeltaTime(0.016), 0.016);
  assert.equal(clampDeltaTime(1.5), 0.05);
});

test('stepFixedAccumulator produces fixed 1/60s steps and caps substeps', () => {
  const fixed = 1 / 60;
  const single = stepFixedAccumulator(0, fixed + 0.001, fixed, 4);
  assert.equal(single.steps, 1);
  assert.ok(single.nextAccumulator >= 0 && single.nextAccumulator < fixed);

  const spiral = stepFixedAccumulator(0, 0.5, fixed, 4);
  assert.equal(spiral.steps, 3);
  assert.ok(spiral.nextAccumulator < fixed);

  const capped = stepFixedAccumulator(0, 0.05, fixed, 2);
  assert.equal(capped.steps, 2);
  assert.ok(capped.nextAccumulator < fixed);
});

test('getClampedPixelRatio enforces hard 1.5 cap and quality preset limits', () => {
  assert.equal(getClampedPixelRatio(3.0, 'high', 1.0), 1.5);
  assert.equal(getClampedPixelRatio(2.0, 'medium', 1.0), 1.25);
  assert.equal(getClampedPixelRatio(2.0, 'low', 1.0), 1.0);
  assert.equal(getClampedPixelRatio(2.0, 'high', 0.8), 1.2);
});

test('computeNextResolutionScale scales down below 36 FPS and recovers above 56 FPS', () => {
  const down = computeNextResolutionScale({
    currentScale: 1.0,
    averageFps: 25,
    quality: 'high',
    adaptiveEnabled: true,
    elapsedSinceChangeSec: 2.0,
  });
  assert.ok(down < 1.0);

  const cooldownBlocked = computeNextResolutionScale({
    currentScale: 0.9,
    averageFps: 20,
    quality: 'high',
    adaptiveEnabled: true,
    elapsedSinceChangeSec: 0.4,
  });
  assert.equal(cooldownBlocked, 0.9);

  const up = computeNextResolutionScale({
    currentScale: 0.85,
    averageFps: 60,
    quality: 'high',
    adaptiveEnabled: true,
    elapsedSinceChangeSec: 2.0,
  });
  assert.ok(up > 0.85);

  const disabled = computeNextResolutionScale({
    currentScale: 0.75,
    averageFps: 20,
    quality: 'high',
    adaptiveEnabled: false,
    elapsedSinceChangeSec: 5.0,
  });
  assert.equal(disabled, 1.0);
});

test('shouldEmitUISnapshot enforces <= 10 Hz cadence unless forced', () => {
  assert.equal(shouldEmitUISnapshot(1000, 1050, false), false);
  assert.equal(shouldEmitUISnapshot(1000, 1100, false), true);
  assert.equal(shouldEmitUISnapshot(1000, 1010, true), true);
});

test('AssetManifest lists Stage 0 assets with explicit fallback strategies', () => {
  const stage0 = listStageAssets(0);
  assert.ok(stage0.length >= 4);
  const player = getManifestEntry('player_base');
  assert.ok(player);
  assert.equal(player?.fallbackType, 'character');
});
