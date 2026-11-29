import { GAME_CONFIG } from '../config/config';
import { clampDeltaTime, stepFixedAccumulator } from './foundationMath';

export interface GameLoopCallbacks {
  onFixedUpdate: (fixedDtSec: number) => void;
  onRender: (frameDtSec: number, rawDtSec: number, alpha: number) => void;
  onVisibilityPauseChange?: (hidden: boolean) => void;
  getWebGLContext?: () => WebGL2RenderingContext | null;
}

export class GameLoop {
  private isSoftwareGl: boolean;
  private callbacks: GameLoopCallbacks;
  private running = false;
  private pausedByVisibility = false;
  private frameHandle = 0;
  private timeoutHandle = 0;
  private lastTimestampMs = 0;
  private accumulatorSec = 0;
  private visibilityListener: (() => void) | null = null;

  constructor(isSoftwareGl: boolean, callbacks: GameLoopCallbacks) {
    this.isSoftwareGl = isSoftwareGl;
    this.callbacks = callbacks;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimestampMs = performance.now();
    this.accumulatorSec = 0;

    if (GAME_CONFIG.simulation.pauseOnTabHidden && !this.visibilityListener) {
      this.visibilityListener = () => {
        const hidden = document.visibilityState === 'hidden';
        this.pausedByVisibility = hidden;
        this.callbacks.onVisibilityPauseChange?.(hidden);
        if (!hidden) {
          this.lastTimestampMs = performance.now();
          this.accumulatorSec = 0;
        }
      };
      document.addEventListener('visibilitychange', this.visibilityListener);
    }

    this.scheduleNextTick();
  }

  public stop(): void {
    this.running = false;
    if (this.frameHandle) {
      cancelAnimationFrame(this.frameHandle);
      this.frameHandle = 0;
    }
    if (this.timeoutHandle) {
      clearTimeout(this.timeoutHandle);
      this.timeoutHandle = 0;
    }
    if (this.visibilityListener) {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
  }

  public isHiddenPaused(): boolean {
    return this.pausedByVisibility;
  }

  private scheduleNextTick(): void {
    if (!this.running) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (this.running) this.tick(performance.now());
      });
    } else {
      this.frameHandle = requestAnimationFrame((nowMs) => {
        if (this.running) this.tick(nowMs);
      });
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.callbacks.getWebGLContext?.();
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.timeoutHandle = window.setTimeout(cb, 80);
      return;
    }

    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.timeoutHandle = window.setTimeout(cb, 80);
      return;
    }

    const poll = () => {
      if (!this.running) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.timeoutHandle = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.timeoutHandle = window.setTimeout(cb, 80);
      }
    };

    this.timeoutHandle = window.setTimeout(poll, 5);
  }

  private tick(nowMs: number): void {
    if (!this.running) return;

    const rawDtSec = Math.max(0.0001, (nowMs - this.lastTimestampMs) / 1000);
    this.lastTimestampMs = nowMs;

    if (!this.pausedByVisibility) {
      const clampedDt = clampDeltaTime(rawDtSec);
      const stepResult = stepFixedAccumulator(this.accumulatorSec, clampedDt);
      this.accumulatorSec = stepResult.nextAccumulator;

      for (let i = 0; i < stepResult.steps; i++) {
        this.callbacks.onFixedUpdate(GAME_CONFIG.simulation.fixedTimestepSec);
      }

      this.callbacks.onRender(clampedDt, rawDtSec, stepResult.alpha);
    }

    this.scheduleNextTick();
  }
}
