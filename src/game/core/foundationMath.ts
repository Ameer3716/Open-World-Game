import { GAME_CONFIG, QUALITY_PRESETS, type QualityLevel } from '../config/config';

export interface FixedStepResult {
  steps: number;
  nextAccumulator: number;
  alpha: number;
}

export function clampDeltaTime(
  rawDtSec: number,
  maxDtSec: number = GAME_CONFIG.simulation.maxFrameDeltaSec,
): number {
  if (!Number.isFinite(rawDtSec) || rawDtSec < 0) {
    return 0;
  }
  return Math.min(rawDtSec, maxDtSec);
}

export function stepFixedAccumulator(
  accumulatorSec: number,
  frameDtSec: number,
  fixedStepSec: number = GAME_CONFIG.simulation.fixedTimestepSec,
  maxSubSteps: number = GAME_CONFIG.simulation.maxSubStepsPerFrame,
): FixedStepResult {
  const safeDt = clampDeltaTime(frameDtSec);
  let acc = Math.max(0, accumulatorSec) + safeDt;
  let steps = 0;

  while (acc >= fixedStepSec && steps < maxSubSteps) {
    acc -= fixedStepSec;
    steps += 1;
  }

  if (steps >= maxSubSteps && acc >= fixedStepSec) {
    acc = acc % fixedStepSec;
  }

  return {
    steps,
    nextAccumulator: acc,
    alpha: fixedStepSec > 0 ? acc / fixedStepSec : 0,
  };
}

export function getClampedPixelRatio(
  devicePixelRatio: number,
  quality: QualityLevel,
  resolutionScale = 1.0,
): number {
  const preset = QUALITY_PRESETS[quality];
  const baseDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const cappedDpr = Math.min(baseDpr, preset.maxPixelRatio, GAME_CONFIG.rendering.hardPixelRatioCap);
  const clampedScale = Math.max(preset.minResolutionScale, Math.min(preset.maxResolutionScale, resolutionScale));
  return Math.max(0.5, Number((cappedDpr * clampedScale).toFixed(3)));
}

export function computeNextResolutionScale(params: {
  currentScale: number;
  averageFps: number;
  quality: QualityLevel;
  adaptiveEnabled: boolean;
  elapsedSinceChangeSec: number;
}): number {
  const { currentScale, averageFps, quality, adaptiveEnabled, elapsedSinceChangeSec } = params;
  const preset = QUALITY_PRESETS[quality];

  if (!adaptiveEnabled) {
    return preset.maxResolutionScale;
  }

  if (elapsedSinceChangeSec < GAME_CONFIG.performance.cooldownSec) {
    return Math.max(preset.minResolutionScale, Math.min(preset.maxResolutionScale, currentScale));
  }

  if (averageFps > 0 && averageFps < GAME_CONFIG.performance.downscaleThresholdFps) {
    return Math.max(
      preset.minResolutionScale,
      Number((currentScale - GAME_CONFIG.performance.scaleStepDown).toFixed(3)),
    );
  }

  if (averageFps >= GAME_CONFIG.performance.upscaleThresholdFps && currentScale < preset.maxResolutionScale) {
    return Math.min(
      preset.maxResolutionScale,
      Number((currentScale + GAME_CONFIG.performance.scaleStepUp).toFixed(3)),
    );
  }

  return Math.max(preset.minResolutionScale, Math.min(preset.maxResolutionScale, currentScale));
}

export function shouldEmitUISnapshot(
  lastEmitMs: number,
  nowMs: number,
  force = false,
  minIntervalMs = GAME_CONFIG.simulation.uiBridgeMinIntervalMs,
): boolean {
  if (force) return true;
  return nowMs - lastEmitMs >= minIntervalMs;
}
