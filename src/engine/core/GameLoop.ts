import { EventBus, engineEventBus } from './EventBus';
import type { PauseReason } from './EventBus';

export const FIXED_TIMESTEP_SEC = 1 / 60;
export const MAX_FRAME_DELTA_SEC = 0.05;
export const MAX_STEPS_PER_FRAME = 5;

export type FixedUpdateCallback = (dt: number, tickCount: number) => void;
export type RenderCallback = (
  alpha: number,
  fps: number,
  paused: boolean,
) => void;

export interface GameLoopOptions {
  fixedDt?: number;
  maxFrameDelta?: number;
  maxStepsPerFrame?: number;
  onUpdate?: FixedUpdateCallback;
  onRender?: RenderCallback;
  eventBus?: EventBus | null;
  renderWhilePaused?: boolean;
  now?: () => number;
}

export interface GameLoopSnapshot {
  running: boolean;
  paused: boolean;
  pauseReasons: PauseReason[];
  fps: number;
  tickCount: number;
  fixedDt: number;
  maxFrameDelta: number;
  accumulator: number;
  alpha: number;
  elapsedSec: number;
}

function defaultNow(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export class GameLoop {
  private readonly fixedDt: number;
  private readonly maxFrameDelta: number;
  private readonly maxStepsPerFrame: number;
  private readonly renderWhilePaused: boolean;
  private readonly eventBus: EventBus | null;
  private readonly nowFn: () => number;

  private onUpdate: FixedUpdateCallback;
  private onRender: RenderCallback;

  private running = false;
  private rafId: number | null = null;
  private tickCount = 0;
  private accumulator = 0;
  private elapsedSec = 0;
  private lastFrameTimeMs: number | null = null;

  private fps = 0;
  private fpsSampleFrames = 0;
  private fpsSampleElapsedSec = 0;
  private smoothedFrameDeltaSec = 0;

  private readonly pauseReasons = new Set<PauseReason>();

  constructor(options: GameLoopOptions = {}) {
    this.fixedDt =
      typeof options.fixedDt === 'number' && options.fixedDt > 0
        ? options.fixedDt
        : FIXED_TIMESTEP_SEC;
    this.maxFrameDelta =
      typeof options.maxFrameDelta === 'number' && options.maxFrameDelta > 0
        ? options.maxFrameDelta
        : MAX_FRAME_DELTA_SEC;
    this.maxStepsPerFrame =
      typeof options.maxStepsPerFrame === 'number' && options.maxStepsPerFrame >= 1
        ? Math.floor(options.maxStepsPerFrame)
        : MAX_STEPS_PER_FRAME;
    this.onUpdate = options.onUpdate ?? (() => {});
    this.onRender = options.onRender ?? (() => {});
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.renderWhilePaused = options.renderWhilePaused ?? true;
    this.nowFn = options.now ?? defaultNow;
  }

  public setCallbacks(callbacks: {
    onUpdate?: FixedUpdateCallback;
    onRender?: RenderCallback;
  }): void {
    if (callbacks.onUpdate !== undefined) {
      this.onUpdate = callbacks.onUpdate;
    }
    if (callbacks.onRender !== undefined) {
      this.onRender = callbacks.onRender;
    }
  }

  public start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.lastFrameTimeMs = this.nowFn();
    this.scheduleNextFrame();
  }

  public stop(): void {
    if (!this.running && this.rafId === null) {
      return;
    }
    this.running = false;
    if (
      this.rafId !== null &&
      typeof cancelAnimationFrame === 'function'
    ) {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
    this.lastFrameTimeMs = null;
    this.fps = 0;
    this.fpsSampleFrames = 0;
    this.fpsSampleElapsedSec = 0;
    this.smoothedFrameDeltaSec = 0;
  }

  public reset(): void {
    this.tickCount = 0;
    this.accumulator = 0;
    this.elapsedSec = 0;
    this.fps = 0;
    this.fpsSampleFrames = 0;
    this.fpsSampleElapsedSec = 0;
    this.smoothedFrameDeltaSec = 0;
    this.lastFrameTimeMs = this.running ? this.nowFn() : null;
  }

  public destroy(): void {
    this.stop();
    this.pauseReasons.clear();
  }

  public pause(reason: PauseReason = 'user'): boolean {
    const wasPaused = this.isPaused();
    this.pauseReasons.add(reason);
    if (!wasPaused) {
      this.eventBus?.emit('engine:pauseChanged', {
        paused: true,
        reason,
      });
      return true;
    }
    return false;
  }

  public resume(reason?: PauseReason): boolean {
    if (!this.isPaused()) {
      return false;
    }
    let emittedReason: PauseReason = reason ?? 'user';
    if (reason !== undefined) {
      if (!this.pauseReasons.has(reason)) {
        return false;
      }
      this.pauseReasons.delete(reason);
    } else {
      const firstReason = this.pauseReasons.values().next().value;
      if (firstReason !== undefined) {
        emittedReason = firstReason;
      }
      this.pauseReasons.clear();
    }

    if (!this.isPaused()) {
      if (this.running) {
        this.lastFrameTimeMs = this.nowFn();
      }
      this.eventBus?.emit('engine:pauseChanged', {
        paused: false,
        reason: emittedReason,
      });
      return true;
    }
    return false;
  }

  public togglePause(reason: PauseReason = 'user'): boolean {
    if (this.isPaused()) {
      this.resume();
      return false;
    }
    this.pause(reason);
    return true;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public isPaused(): boolean {
    return this.pauseReasons.size > 0;
  }

  public getPauseReasons(): PauseReason[] {
    return Array.from(this.pauseReasons);
  }

  public getFps(): number {
    return this.fps;
  }

  public getTickCount(): number {
    return this.tickCount;
  }

  public getFixedDt(): number {
    return this.fixedDt;
  }

  public getMaxFrameDelta(): number {
    return this.maxFrameDelta;
  }

  public getElapsedSec(): number {
    return this.elapsedSec;
  }

  public getAlpha(): number {
    const ratio = this.accumulator / this.fixedDt;
    if (!Number.isFinite(ratio) || ratio < 0) {
      return 0;
    }
    return ratio >= 1 ? 0.9999 : ratio;
  }

  public getSnapshot(): GameLoopSnapshot {
    return {
      running: this.running,
      paused: this.isPaused(),
      pauseReasons: this.getPauseReasons(),
      fps: this.fps,
      tickCount: this.tickCount,
      fixedDt: this.fixedDt,
      maxFrameDelta: this.maxFrameDelta,
      accumulator: this.accumulator,
      alpha: this.getAlpha(),
      elapsedSec: this.elapsedSec,
    };
  }

  public stepFrame(nowMs: number): number {
    const paused = this.isPaused();
    if (this.lastFrameTimeMs === null) {
      this.lastFrameTimeMs = nowMs;
      if (!paused || this.renderWhilePaused) {
        this.onRender(this.getAlpha(), this.fps, paused);
      }
      return 0;
    }

    const rawDeltaSec = (nowMs - this.lastFrameTimeMs) / 1000;
    this.lastFrameTimeMs = nowMs;

    if (!Number.isFinite(rawDeltaSec) || rawDeltaSec <= 0) {
      if (!paused || this.renderWhilePaused) {
        this.onRender(this.getAlpha(), this.fps, paused);
      }
      return 0;
    }

    this.updateFps(rawDeltaSec);

    const clampedDeltaSec = Math.min(rawDeltaSec, this.maxFrameDelta);
    let stepsThisFrame = 0;

    if (!paused) {
      this.accumulator += clampedDeltaSec;
      while (
        this.accumulator >= this.fixedDt &&
        stepsThisFrame < this.maxStepsPerFrame
      ) {
        this.tickCount += 1;
        this.elapsedSec += this.fixedDt;
        this.accumulator -= this.fixedDt;
        stepsThisFrame += 1;
        this.onUpdate(this.fixedDt, this.tickCount);
        this.eventBus?.emit('engine:tick', {
          tickCount: this.tickCount,
          dt: this.fixedDt,
          fps: this.fps,
        });
      }

      if (
        stepsThisFrame >= this.maxStepsPerFrame &&
        this.accumulator >= this.fixedDt
      ) {
        this.accumulator = this.accumulator % this.fixedDt;
      }
    }

    const stillPaused = this.isPaused();
    if (!stillPaused || this.renderWhilePaused) {
      this.onRender(this.getAlpha(), this.fps, stillPaused);
    }

    return stepsThisFrame;
  }

  private updateFps(rawDeltaSec: number): void {
    if (
      !Number.isFinite(rawDeltaSec) ||
      rawDeltaSec <= 0.0001 ||
      rawDeltaSec >= 0.5
    ) {
      return;
    }

    this.smoothedFrameDeltaSec =
      this.smoothedFrameDeltaSec === 0
        ? rawDeltaSec
        : this.smoothedFrameDeltaSec * 0.85 + rawDeltaSec * 0.15;

    this.fpsSampleFrames += 1;
    this.fpsSampleElapsedSec += rawDeltaSec;

    if (this.fpsSampleElapsedSec >= 0.25) {
      const measured = this.fpsSampleFrames / this.fpsSampleElapsedSec;
      this.fps = Number.isFinite(measured)
        ? Math.round(measured * 10) / 10
        : this.fps;
      this.fpsSampleFrames = 0;
      this.fpsSampleElapsedSec = 0;
    } else if (
      this.fps === 0 &&
      this.fpsSampleFrames >= 2 &&
      this.fpsSampleElapsedSec > 0
    ) {
      const warmup = this.fpsSampleFrames / this.fpsSampleElapsedSec;
      this.fps = Number.isFinite(warmup)
        ? Math.min(240, Math.round(warmup * 10) / 10)
        : 60;
    } else if (this.fps === 0 && this.smoothedFrameDeltaSec >= 0.004) {
      const firstFrameEstimate = 1 / this.smoothedFrameDeltaSec;
      this.fps = Number.isFinite(firstFrameEstimate)
        ? Math.min(240, Math.round(firstFrameEstimate * 10) / 10)
        : 60;
    }
  }

  private scheduleNextFrame(): void {
    if (!this.running || typeof requestAnimationFrame !== 'function') {
      return;
    }
    this.rafId = requestAnimationFrame(this.onAnimationFrame);
  }

  private readonly onAnimationFrame = (nowMs: number): void => {
    if (!this.running) {
      return;
    }
    this.rafId = null;
    this.stepFrame(nowMs);
    if (this.running) {
      this.scheduleNextFrame();
    }
  };
}

export function createGameLoop(options?: GameLoopOptions): GameLoop {
  return new GameLoop(options);
}
