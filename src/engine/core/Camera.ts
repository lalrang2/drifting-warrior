import { VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../../ui/theme';

export const CAMERA_DEADZONE_WIDTH = 28;
export const CAMERA_DEADZONE_HEIGHT = 18;
export const CAMERA_LOOKAHEAD_FACTOR_X = 0.28;
export const CAMERA_LOOKAHEAD_FACTOR_Y = 0.22;
export const CAMERA_LOOKAHEAD_MAX_X = 42;
export const CAMERA_LOOKAHEAD_MAX_Y = 24;
export const CAMERA_LOOKAHEAD_SMOOTH_RATE = 4.0;
export const CAMERA_FOLLOW_DAMPING = 6.5;
export const CAMERA_DEFAULT_ZOOM = 1.0;
export const CAMERA_MIN_ZOOM = 0.85;
export const CAMERA_MAX_ZOOM = 1.25;
export const CAMERA_ZOOM_SMOOTH_RATE = 6.5;
export const CAMERA_ARENA_BLEND_SEC = 0.4;

export interface CameraBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface CameraTarget {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
}

export interface CameraOptions {
  viewportWidth?: number;
  viewportHeight?: number;
  worldBounds?: CameraBounds;
  zoom?: number;
  screenShakeEnabled?: boolean;
}

export interface CameraSnapshot {
  x: number;
  y: number;
  drawX: number;
  drawY: number;
  centerX: number;
  centerY: number;
  anchorX: number;
  anchorY: number;
  lookAheadX: number;
  lookAheadY: number;
  zoom: number;
  targetZoom: number;
  viewWidth: number;
  viewHeight: number;
  shakeX: number;
  shakeY: number;
  arenaActive: boolean;
}

export function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

export function sanitizeNumber(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function createBoundsFromSize(
  width: number,
  height: number,
  minX = 0,
  minY = 0,
): CameraBounds {
  const safeMinX = sanitizeNumber(minX, 0);
  const safeMinY = sanitizeNumber(minY, 0);
  const safeWidth = Math.max(1, sanitizeNumber(width, VIRTUAL_WIDTH));
  const safeHeight = Math.max(1, sanitizeNumber(height, VIRTUAL_HEIGHT));
  return {
    minX: safeMinX,
    minY: safeMinY,
    maxX: safeMinX + safeWidth,
    maxY: safeMinY + safeHeight,
  };
}

function normalizeBounds(bounds: CameraBounds): CameraBounds {
  const minX = sanitizeNumber(bounds.minX, 0);
  const minY = sanitizeNumber(bounds.minY, 0);
  const maxX = Math.max(minX + 1, sanitizeNumber(bounds.maxX, minX + VIRTUAL_WIDTH));
  const maxY = Math.max(minY + 1, sanitizeNumber(bounds.maxY, minY + VIRTUAL_HEIGHT));
  return { minX, minY, maxX, maxY };
}

function clampCenterToBounds(
  cx: number,
  cy: number,
  bounds: CameraBounds,
  viewWidth: number,
  viewHeight: number,
): { cx: number; cy: number } {
  const spanX = bounds.maxX - bounds.minX;
  const spanY = bounds.maxY - bounds.minY;
  const clampedX =
    spanX <= viewWidth
      ? (bounds.minX + bounds.maxX) * 0.5
      : clampValue(cx, bounds.minX + viewWidth * 0.5, bounds.maxX - viewWidth * 0.5);
  const clampedY =
    spanY <= viewHeight
      ? (bounds.minY + bounds.maxY) * 0.5
      : clampValue(cy, bounds.minY + viewHeight * 0.5, bounds.maxY - viewHeight * 0.5);
  return { cx: clampedX, cy: clampedY };
}

export class Camera {
  private viewportWidth: number;
  private viewportHeight: number;
  private worldBounds: CameraBounds;
  private arenaBounds: CameraBounds | null = null;
  private arenaBlend = 0;

  private zoom: number;
  private targetZoom: number;
  private anchorX: number;
  private anchorY: number;
  private lookAheadX = 0;
  private lookAheadY = 0;
  private centerX: number;
  private centerY: number;

  private screenShakeEnabled: boolean;
  private shakeAmplitude = 0;
  private shakeDurationSec = 0;
  private shakeRemainingSec = 0;
  private shakeElapsedSec = 0;
  private shakeX = 0;
  private shakeY = 0;

  constructor(options: CameraOptions = {}) {
    this.viewportWidth = Math.max(1, sanitizeNumber(options.viewportWidth, VIRTUAL_WIDTH));
    this.viewportHeight = Math.max(1, sanitizeNumber(options.viewportHeight, VIRTUAL_HEIGHT));
    this.worldBounds = normalizeBounds(
      options.worldBounds ?? createBoundsFromSize(this.viewportWidth, this.viewportHeight),
    );
    const initialZoom = clampValue(
      sanitizeNumber(options.zoom, CAMERA_DEFAULT_ZOOM),
      CAMERA_MIN_ZOOM,
      CAMERA_MAX_ZOOM,
    );
    this.zoom = initialZoom;
    this.targetZoom = initialZoom;
    this.screenShakeEnabled = options.screenShakeEnabled ?? true;

    const startCenterX = (this.worldBounds.minX + this.worldBounds.maxX) * 0.5;
    const startCenterY = (this.worldBounds.minY + this.worldBounds.maxY) * 0.5;
    this.anchorX = startCenterX;
    this.anchorY = startCenterY;
    this.centerX = startCenterX;
    this.centerY = startCenterY;
    this.applyImmediateClamp();
  }

  public setViewportSize(width: number, height: number): void {
    this.viewportWidth = Math.max(1, sanitizeNumber(width, VIRTUAL_WIDTH));
    this.viewportHeight = Math.max(1, sanitizeNumber(height, VIRTUAL_HEIGHT));
    this.applyImmediateClamp();
  }

  public getViewSize(): { width: number; height: number } {
    return {
      width: this.viewportWidth / this.zoom,
      height: this.viewportHeight / this.zoom,
    };
  }

  public setWorldBounds(bounds: CameraBounds): void {
    this.worldBounds = normalizeBounds(bounds);
    this.applyImmediateClamp();
  }

  public getWorldBounds(): CameraBounds {
    return { ...this.worldBounds };
  }

  public setArenaBounds(bounds: CameraBounds | null): void {
    this.arenaBounds = bounds ? normalizeBounds(bounds) : null;
  }

  public getArenaBounds(): CameraBounds | null {
    return this.arenaBounds ? { ...this.arenaBounds } : null;
  }

  public setZoom(zoom: number, immediate = false): void {
    const clamped = clampValue(
      sanitizeNumber(zoom, CAMERA_DEFAULT_ZOOM),
      CAMERA_MIN_ZOOM,
      CAMERA_MAX_ZOOM,
    );
    this.targetZoom = clamped;
    if (immediate) {
      this.zoom = clamped;
      this.applyImmediateClamp();
    }
  }

  public getZoom(): number {
    return this.zoom;
  }

  public setScreenShakeEnabled(enabled: boolean): void {
    this.screenShakeEnabled = enabled;
    if (!enabled) {
      this.shakeRemainingSec = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }

  public triggerShake(amplitudePx = 2.5, durationSec = 0.16): void {
    if (!this.screenShakeEnabled) {
      return;
    }
    const safeAmp = Math.max(0, sanitizeNumber(amplitudePx, 2.5));
    const safeDur = Math.max(0.01, sanitizeNumber(durationSec, 0.16));
    if (safeAmp >= this.shakeAmplitude || this.shakeRemainingSec <= 0) {
      this.shakeAmplitude = safeAmp;
      this.shakeDurationSec = safeDur;
      this.shakeRemainingSec = safeDur;
      this.shakeElapsedSec = 0;
    }
  }

  public snapTo(target: CameraTarget): CameraSnapshot {
    const tx = sanitizeNumber(target.x, this.anchorX);
    const ty = sanitizeNumber(target.y, this.anchorY);
    this.anchorX = tx;
    this.anchorY = ty;
    this.lookAheadX = 0;
    this.lookAheadY = 0;
    this.zoom = this.targetZoom;
    this.arenaBlend = this.arenaBounds ? 1 : 0;
    const clamped = this.computeClampedGoal(tx, ty);
    this.centerX = clamped.cx;
    this.centerY = clamped.cy;
    return this.getSnapshot();
  }

  public update(target: CameraTarget, dt: number): CameraSnapshot {
    const safeDt = clampValue(sanitizeNumber(dt, 1 / 60), 0, 0.1);
    const tx = sanitizeNumber(target.x, this.anchorX);
    const ty = sanitizeNumber(target.y, this.anchorY);
    const vx = sanitizeNumber(target.vx, 0);
    const vy = sanitizeNumber(target.vy, 0);

    const halfDzW = CAMERA_DEADZONE_WIDTH * 0.5;
    const halfDzH = CAMERA_DEADZONE_HEIGHT * 0.5;
    const dx = tx - this.anchorX;
    const dy = ty - this.anchorY;
    if (dx > halfDzW) {
      this.anchorX = tx - halfDzW;
    } else if (dx < -halfDzW) {
      this.anchorX = tx + halfDzW;
    }
    if (dy > halfDzH) {
      this.anchorY = ty - halfDzH;
    } else if (dy < -halfDzH) {
      this.anchorY = ty + halfDzH;
    }

    const desiredLookX = clampValue(
      vx * CAMERA_LOOKAHEAD_FACTOR_X,
      -CAMERA_LOOKAHEAD_MAX_X,
      CAMERA_LOOKAHEAD_MAX_X,
    );
    const desiredLookY = clampValue(
      vy * CAMERA_LOOKAHEAD_FACTOR_Y,
      -CAMERA_LOOKAHEAD_MAX_Y,
      CAMERA_LOOKAHEAD_MAX_Y,
    );
    const lookAlpha = 1 - Math.exp(-CAMERA_LOOKAHEAD_SMOOTH_RATE * safeDt);
    this.lookAheadX += (desiredLookX - this.lookAheadX) * lookAlpha;
    this.lookAheadY += (desiredLookY - this.lookAheadY) * lookAlpha;

    const zoomAlpha = 1 - Math.exp(-CAMERA_ZOOM_SMOOTH_RATE * safeDt);
    this.zoom += (this.targetZoom - this.zoom) * zoomAlpha;
    this.zoom = clampValue(this.zoom, CAMERA_MIN_ZOOM, CAMERA_MAX_ZOOM);

    const arenaStep = safeDt / CAMERA_ARENA_BLEND_SEC;
    this.arenaBlend = this.arenaBounds
      ? Math.min(1, this.arenaBlend + arenaStep)
      : Math.max(0, this.arenaBlend - arenaStep);

    const goal = this.computeClampedGoal(
      this.anchorX + this.lookAheadX,
      this.anchorY + this.lookAheadY,
    );
    const followAlpha = 1 - Math.exp(-CAMERA_FOLLOW_DAMPING * safeDt);
    this.centerX += (goal.cx - this.centerX) * followAlpha;
    this.centerY += (goal.cy - this.centerY) * followAlpha;
    this.applyImmediateClamp();
    this.updateShake(safeDt);
    return this.getSnapshot();
  }

  public getParallaxOffset(scrollFactor: number): { x: number; y: number } {
    const factor = sanitizeNumber(scrollFactor, 1);
    const topLeft = this.getTopLeftFloat();
    return {
      x: Math.round(topLeft.x * factor),
      y: Math.round(topLeft.y * factor),
    };
  }

  public getDrawPosition(): { x: number; y: number } {
    const topLeft = this.getTopLeftFloat();
    return {
      x: Math.round(topLeft.x),
      y: Math.round(topLeft.y),
    };
  }

  public worldToScreen(worldX: number, worldY: number): { x: number; y: number } {
    const topLeft = this.getTopLeftFloat();
    return {
      x: (sanitizeNumber(worldX, 0) - topLeft.x) * this.zoom,
      y: (sanitizeNumber(worldY, 0) - topLeft.y) * this.zoom,
    };
  }

  public screenToWorld(screenX: number, screenY: number): { x: number; y: number } {
    const topLeft = this.getTopLeftFloat();
    return {
      x: sanitizeNumber(screenX, 0) / this.zoom + topLeft.x,
      y: sanitizeNumber(screenY, 0) / this.zoom + topLeft.y,
    };
  }

  public getSnapshot(): CameraSnapshot {
    const topLeft = this.getTopLeftFloat();
    const view = this.getViewSize();
    return {
      x: topLeft.x,
      y: topLeft.y,
      drawX: Math.round(topLeft.x),
      drawY: Math.round(topLeft.y),
      centerX: this.centerX,
      centerY: this.centerY,
      anchorX: this.anchorX,
      anchorY: this.anchorY,
      lookAheadX: this.lookAheadX,
      lookAheadY: this.lookAheadY,
      zoom: this.zoom,
      targetZoom: this.targetZoom,
      viewWidth: view.width,
      viewHeight: view.height,
      shakeX: this.shakeX,
      shakeY: this.shakeY,
      arenaActive: this.arenaBounds !== null,
    };
  }

  private getTopLeftFloat(): { x: number; y: number } {
    const view = this.getViewSize();
    return {
      x: this.centerX - view.width * 0.5 + this.shakeX,
      y: this.centerY - view.height * 0.5 + this.shakeY,
    };
  }

  private computeClampedGoal(rawCx: number, rawCy: number): { cx: number; cy: number } {
    const view = this.getViewSize();
    const worldClamped = clampCenterToBounds(rawCx, rawCy, this.worldBounds, view.width, view.height);
    if (!this.arenaBounds || this.arenaBlend <= 0) {
      return worldClamped;
    }
    const arenaClamped = clampCenterToBounds(rawCx, rawCy, this.arenaBounds, view.width, view.height);
    const clampedArena = clampCenterToBounds(
      arenaClamped.cx,
      arenaClamped.cy,
      this.worldBounds,
      view.width,
      view.height,
    );
    return {
      cx: worldClamped.cx + (clampedArena.cx - worldClamped.cx) * this.arenaBlend,
      cy: worldClamped.cy + (clampedArena.cy - worldClamped.cy) * this.arenaBlend,
    };
  }

  private applyImmediateClamp(): void {
    const view = this.getViewSize();
    const clamped = clampCenterToBounds(this.centerX, this.centerY, this.worldBounds, view.width, view.height);
    this.centerX = clamped.cx;
    this.centerY = clamped.cy;
  }

  private updateShake(dt: number): void {
    if (!this.screenShakeEnabled || this.shakeRemainingSec <= 0) {
      this.shakeRemainingSec = 0;
      this.shakeX = 0;
      this.shakeY = 0;
      return;
    }
    this.shakeRemainingSec = Math.max(0, this.shakeRemainingSec - dt);
    this.shakeElapsedSec += dt;
    const decay = this.shakeDurationSec > 0 ? this.shakeRemainingSec / this.shakeDurationSec : 0;
    const mag = this.shakeAmplitude * decay;
    this.shakeX = Math.sin(this.shakeElapsedSec * 92) * mag;
    this.shakeY = Math.cos(this.shakeElapsedSec * 118) * mag * 0.8;
  }
}

export function createCamera(options?: CameraOptions): Camera {
  return new Camera(options);
}
