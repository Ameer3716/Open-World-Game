import { GAME_CONFIG, QUALITY_PRESETS, type QualityLevel } from '../config/config';
import { computeNextResolutionScale } from './foundationMath';

export interface PerformanceMetrics {
  fps: number;
  frameTimeMs: number;
  resolutionScale: number;
  memoryMb: number | null;
}

interface MemoryPerformance {
  memory?: {
    usedJSHeapSize: number;
  };
}

export class PerformanceMonitor {
  private samples: number[] = [];
  private sampleIndex = 0;
  private filled = false;
  private windowSize = GAME_CONFIG.performance.fpsSampleWindow;
  private adaptiveEnabled: boolean = GAME_CONFIG.performance.adaptiveResolutionDefault;
  private resolutionScale = 1.0;
  private elapsedSinceScaleChange = 0;
  private lastFps = 60;
  private lastFrameTimeMs = 16.67;

  constructor() {
    this.samples = new Array<number>(this.windowSize).fill(1 / 60);
  }

  public setAdaptiveEnabled(enabled: boolean, quality: QualityLevel): number {
    this.adaptiveEnabled = enabled;
    if (!enabled) {
      this.resolutionScale = QUALITY_PRESETS[quality].maxResolutionScale;
    }
    return this.resolutionScale;
  }

  public isAdaptiveEnabled(): boolean {
    return this.adaptiveEnabled;
  }

  public resetScaleForQuality(quality: QualityLevel): number {
    this.resolutionScale = QUALITY_PRESETS[quality].maxResolutionScale;
    this.elapsedSinceScaleChange = 0;
    return this.resolutionScale;
  }

  public recordFrame(
    rawDtSec: number,
    quality: QualityLevel,
    isSoftwareGl: boolean,
  ): { metrics: PerformanceMetrics; scaleChanged: boolean } {
    const safeDt = Math.max(0.001, Math.min(rawDtSec, 0.25));
    this.samples[this.sampleIndex] = safeDt;
    this.sampleIndex = (this.sampleIndex + 1) % this.windowSize;
    if (this.sampleIndex === 0) this.filled = true;

    const count = this.filled ? this.windowSize : Math.max(1, this.sampleIndex);
    let total = 0;
    for (let i = 0; i < count; i++) {
      total += this.samples[i];
    }
    const avgDt = total / count;
    this.lastFps = Math.round(1 / avgDt);
    this.lastFrameTimeMs = Math.round(avgDt * 1000 * 10) / 10;

    let scaleChanged = false;
    this.elapsedSinceScaleChange += safeDt;

    if (!isSoftwareGl && this.filled) {
      const nextScale = computeNextResolutionScale({
        currentScale: this.resolutionScale,
        averageFps: this.lastFps,
        quality,
        adaptiveEnabled: this.adaptiveEnabled,
        elapsedSinceChangeSec: this.elapsedSinceScaleChange,
      });
      if (Math.abs(nextScale - this.resolutionScale) > 0.001) {
        this.resolutionScale = nextScale;
        this.elapsedSinceScaleChange = 0;
        scaleChanged = true;
      }
    }

    const memPerf = performance as unknown as MemoryPerformance;
    const memoryMb = memPerf.memory
      ? Math.round(memPerf.memory.usedJSHeapSize / (1024 * 1024))
      : null;

    return {
      metrics: {
        fps: this.lastFps,
        frameTimeMs: this.lastFrameTimeMs,
        resolutionScale: this.resolutionScale,
        memoryMb,
      },
      scaleChanged,
    };
  }
}
