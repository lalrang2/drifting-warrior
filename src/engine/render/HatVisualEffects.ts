import type { HatState } from '../../data/schemas';
import type { Camera, CameraSnapshot } from '../core/Camera';
import { FIXED_TIMESTEP_SEC } from '../core/GameLoop';
import type { InputManager } from '../core/InputManager';
import { normalizeVector2D } from '../core/InputVector';
import type { HeroEntity } from '../entities/HeroEntity';
import {
  HAT_MAX_RANGE,
  HAT_MOUNT_OFFSET_Y,
} from '../mechanics/HatPossession';
import type { HatSnapshot, HatStepResult } from '../mechanics/HatPossession';
import { HERO_PALETTE } from './HeroSpriteRenderer';
import type { ParticlePool } from './ParticlePool';
import { snapPixelCoord } from './PixelCanvas';

export const MAX_HAT_TRAIL_POINTS = 12;
export const MAX_HAT_DEFLECT_RINGS = 6;
export const HAT_TRAIL_LIFETIME_SEC = 0.18;
export const HAT_TRAIL_MIN_SPACING_PX = 2.5;
export const HAT_GLINT_EMIT_INTERVAL_SEC = 0.036;
export const HAT_DEFLECT_RING_DURATION_SEC = 0.2;
export const HAT_DEFLECT_SPARK_COUNT = 8;

export const HAT_RETICLE_PALETTE = {
  outline: HERO_PALETTE.outline,
  readyLight: HERO_PALETTE.hatLight,
  readyAccent: HERO_PALETTE.hatBandLight,
  readyMid: HERO_PALETTE.hatBandMid,
  activeGold: HERO_PALETTE.flameGold,
  activeCore: HERO_PALETTE.flameCore,
  returnAmber: HERO_PALETTE.flameTip,
} as const;

export interface HatTrailPoint {
  active: boolean;
  x: number;
  y: number;
  spinAngleRad: number;
  state: HatState;
  ageSec: number;
}

export interface HatDeflectRing {
  active: boolean;
  x: number;
  y: number;
  normalX: number;
  normalY: number;
  ageSec: number;
  maxAgeSec: number;
}

export interface HatVisualEffectsOptions {
  particlePool?: ParticlePool | null;
}

export interface HatVisualRenderContext {
  hero: HeroEntity;
  hat: HatSnapshot;
  inputManager?: InputManager | null;
  camera?: Camera | CameraSnapshot | null;
  paused?: boolean;
  elapsedSec?: number;
}

export interface HatVisualEffectsSnapshot {
  activeTrailCount: number;
  activeDeflectRingCount: number;
  totalDeflectionsVisualized: number;
}

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function isDetachedSpinState(state: HatState): boolean {
  return (
    state === 'InFlight' ||
    state === 'TargetEval' ||
    state === 'RemoteInteract' ||
    state === 'Returning'
  );
}

function createEmptyTrailPoint(): HatTrailPoint {
  return {
    active: false,
    x: 0,
    y: 0,
    spinAngleRad: 0,
    state: 'Ready',
    ageSec: 0,
  };
}

function createEmptyDeflectRing(): HatDeflectRing {
  return {
    active: false,
    x: 0,
    y: 0,
    normalX: 0,
    normalY: -1,
    ageSec: 0,
    maxAgeSec: HAT_DEFLECT_RING_DURATION_SEC,
  };
}

function drawSteppedPixelSegment(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  color: string,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  const offset = thickness > 1 ? -1 : 0;
  ctx.fillStyle = color;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const px = snapPixelCoord(x0 + dx * t) + offset;
    const py = snapPixelCoord(y0 + dy * t) + offset;
    ctx.fillRect(px, py, thickness, thickness);
  }
}

export class HatVisualEffects {
  private particlePool: ParticlePool | null;
  private readonly trailPoints: HatTrailPoint[];
  private readonly orderedTrail: HatTrailPoint[] = [];
  private readonly deflectRings: HatDeflectRing[];
  private trailHead = 0;
  private glintAccumulatorSec = 0;
  private sampleAccumulatorSec = 0;
  private lastSampleX = Number.NaN;
  private lastSampleY = Number.NaN;
  private totalDeflectionsVisualized = 0;

  constructor(options: HatVisualEffectsOptions = {}) {
    this.particlePool = options.particlePool ?? null;
    this.trailPoints = Array.from({ length: MAX_HAT_TRAIL_POINTS }, () =>
      createEmptyTrailPoint(),
    );
    this.deflectRings = Array.from({ length: MAX_HAT_DEFLECT_RINGS }, () =>
      createEmptyDeflectRing(),
    );
  }

  public setParticlePool(pool: ParticlePool | null): void {
    this.particlePool = pool;
  }

  public clear(): void {
    for (let i = 0; i < this.trailPoints.length; i += 1) {
      this.trailPoints[i].active = false;
    }
    for (let i = 0; i < this.deflectRings.length; i += 1) {
      this.deflectRings[i].active = false;
    }
    this.orderedTrail.length = 0;
    this.trailHead = 0;
    this.glintAccumulatorSec = 0;
    this.sampleAccumulatorSec = 0;
    this.lastSampleX = Number.NaN;
    this.lastSampleY = Number.NaN;
  }

  public update(
    hatSnap: HatSnapshot,
    stepResult?: HatStepResult | null,
    dt: number = FIXED_TIMESTEP_SEC,
  ): void {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;

    for (let i = 0; i < this.trailPoints.length; i += 1) {
      const pt = this.trailPoints[i];
      if (!pt.active) {
        continue;
      }
      pt.ageSec += safeDt;
      if (pt.ageSec >= HAT_TRAIL_LIFETIME_SEC) {
        pt.active = false;
      }
    }

    for (let i = 0; i < this.deflectRings.length; i += 1) {
      const ring = this.deflectRings[i];
      if (!ring.active) {
        continue;
      }
      ring.ageSec += safeDt;
      if (ring.ageSec >= ring.maxAgeSec) {
        ring.active = false;
      }
    }

    if (stepResult?.didThrow) {
      this.lastSampleX = Number.NaN;
      this.lastSampleY = Number.NaN;
      this.sampleAccumulatorSec = 0;
      this.glintAccumulatorSec = HAT_GLINT_EMIT_INTERVAL_SEC;
    }

    if (stepResult?.didDeflect) {
      this.spawnDeflectBurst(
        stepResult.deflectX,
        stepResult.deflectY,
        stepResult.deflectNormalX,
        stepResult.deflectNormalY,
      );
      this.pushTrailSample(
        hatSnap.x,
        hatSnap.y,
        hatSnap.spinAngleRad,
        hatSnap.state,
      );
    }

    if (isDetachedSpinState(hatSnap.state)) {
      this.sampleAccumulatorSec += safeDt;
      const distSinceLast = Number.isFinite(this.lastSampleX)
        ? Math.hypot(hatSnap.x - this.lastSampleX, hatSnap.y - this.lastSampleY)
        : HAT_TRAIL_MIN_SPACING_PX + 1;
      if (
        distSinceLast >= HAT_TRAIL_MIN_SPACING_PX ||
        this.sampleAccumulatorSec >= 0.016
      ) {
        this.pushTrailSample(
          hatSnap.x,
          hatSnap.y,
          hatSnap.spinAngleRad,
          hatSnap.state,
        );
        this.sampleAccumulatorSec = 0;
      }

      if (
        this.particlePool &&
        (hatSnap.state === 'InFlight' || hatSnap.state === 'Returning')
      ) {
        this.glintAccumulatorSec += safeDt;
        while (this.glintAccumulatorSec >= HAT_GLINT_EMIT_INTERVAL_SEC) {
          this.glintAccumulatorSec -= HAT_GLINT_EMIT_INTERVAL_SEC;
          this.emitSpinRimGlint(hatSnap);
        }
      }
    } else if (hatSnap.state === 'Ready') {
      this.lastSampleX = Number.NaN;
      this.lastSampleY = Number.NaN;
      this.glintAccumulatorSec = 0;
      this.sampleAccumulatorSec = 0;
    }
  }

  public spawnDeflectBurst(
    x: number,
    y: number,
    normalX: number,
    normalY: number,
  ): void {
    const sx = sanitizeFinite(x, 0);
    const sy = sanitizeFinite(y, 0);
    const norm = normalizeVector2D(normalX, normalY);
    const nx = norm.active ? norm.x : 0;
    const ny = norm.active ? norm.y : -1;

    let targetRing = this.deflectRings[0];
    let oldestAge = -1;
    for (let i = 0; i < this.deflectRings.length; i += 1) {
      const candidate = this.deflectRings[i];
      if (!candidate.active) {
        targetRing = candidate;
        break;
      }
      if (candidate.ageSec > oldestAge) {
        oldestAge = candidate.ageSec;
        targetRing = candidate;
      }
    }

    targetRing.active = true;
    targetRing.x = sx;
    targetRing.y = sy;
    targetRing.normalX = nx;
    targetRing.normalY = ny;
    targetRing.ageSec = 0;
    targetRing.maxAgeSec = HAT_DEFLECT_RING_DURATION_SEC;
    this.totalDeflectionsVisualized += 1;

    if (!this.particlePool) {
      return;
    }

    const baseAngle = Math.atan2(ny, nx);
    for (let i = 0; i < HAT_DEFLECT_SPARK_COUNT; i += 1) {
      const spread =
        ((i / Math.max(1, HAT_DEFLECT_SPARK_COUNT - 1)) - 0.5) * 1.65;
      const angle = baseAngle + spread;
      const speed = 46 + (i % 3) * 22;
      this.particlePool.spawn({
        kind: 'spark',
        shape: i % 2 === 0 ? 'streak' : 'square',
        x: sx + nx * 2,
        y: sy + ny * 2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        drag: 5.2,
        maxLifeSec: 0.16 + (i % 2) * 0.05,
        sizeStart: i % 3 === 0 ? 2 : 1,
        sizeEnd: 1,
        colorStart: HAT_RETICLE_PALETTE.activeCore,
        colorMid: HAT_RETICLE_PALETTE.activeGold,
        colorEnd: HAT_RETICLE_PALETTE.readyAccent,
        alphaStart: 0.96,
        alphaEnd: 0,
      });
    }
  }

  public renderWorldEffects(
    ctx: CanvasRenderingContext2D,
    context: HatVisualRenderContext,
  ): void {
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    this.renderSpinningTrail(ctx);
    this.renderDeflectRings(ctx);

    if (!context.paused) {
      this.renderMouseAimReticle(ctx, context);
    }

    ctx.restore();
  }

  public getSnapshot(): HatVisualEffectsSnapshot {
    let activeTrailCount = 0;
    for (let i = 0; i < this.trailPoints.length; i += 1) {
      if (this.trailPoints[i].active) {
        activeTrailCount += 1;
      }
    }
    let activeDeflectRingCount = 0;
    for (let i = 0; i < this.deflectRings.length; i += 1) {
      if (this.deflectRings[i].active) {
        activeDeflectRingCount += 1;
      }
    }
    return {
      activeTrailCount,
      activeDeflectRingCount,
      totalDeflectionsVisualized: this.totalDeflectionsVisualized,
    };
  }

  private pushTrailSample(
    x: number,
    y: number,
    spinAngleRad: number,
    state: HatState,
  ): void {
    const slot = this.trailPoints[this.trailHead];
    slot.active = true;
    slot.x = sanitizeFinite(x, 0);
    slot.y = sanitizeFinite(y, 0);
    slot.spinAngleRad = sanitizeFinite(spinAngleRad, 0);
    slot.state = state;
    slot.ageSec = 0;
    this.trailHead = (this.trailHead + 1) % this.trailPoints.length;
    this.lastSampleX = slot.x;
    this.lastSampleY = slot.y;
  }

  private emitSpinRimGlint(hatSnap: HatSnapshot): void {
    if (!this.particlePool) {
      return;
    }
    const rimX = hatSnap.x + Math.cos(hatSnap.spinAngleRad) * 6;
    const rimY = hatSnap.y + Math.sin(hatSnap.spinAngleRad) * 2.5;
    const isReturning = hatSnap.state === 'Returning';
    this.particlePool.spawn({
      kind: 'spark',
      shape: 'square',
      x: rimX,
      y: rimY,
      vx: -hatSnap.vx * 0.08,
      vy: -hatSnap.vy * 0.08 - 6,
      drag: 4.5,
      maxLifeSec: 0.14,
      sizeStart: 1,
      sizeEnd: 1,
      colorStart: isReturning
        ? HAT_RETICLE_PALETTE.activeGold
        : HAT_RETICLE_PALETTE.activeCore,
      colorMid: isReturning
        ? HAT_RETICLE_PALETTE.returnAmber
        : HAT_RETICLE_PALETTE.readyAccent,
      colorEnd: HAT_RETICLE_PALETTE.readyMid,
      alphaStart: 0.85,
      alphaEnd: 0,
    });
  }

  private renderSpinningTrail(ctx: CanvasRenderingContext2D): void {
    this.orderedTrail.length = 0;
    for (let i = 0; i < this.trailPoints.length; i += 1) {
      const pt = this.trailPoints[i];
      if (pt.active && pt.ageSec < HAT_TRAIL_LIFETIME_SEC) {
        this.orderedTrail.push(pt);
      }
    }
    if (this.orderedTrail.length === 0) {
      return;
    }
    this.orderedTrail.sort((a, b) => b.ageSec - a.ageSec);

    for (let i = 0; i < this.orderedTrail.length; i += 1) {
      const pt = this.orderedTrail[i];
      const lifeFrac = Math.max(0, 1 - pt.ageSec / HAT_TRAIL_LIFETIME_SEC);
      const isReturning = pt.state === 'Returning';
      const color =
        lifeFrac > 0.65
          ? isReturning
            ? HAT_RETICLE_PALETTE.activeGold
            : HAT_RETICLE_PALETTE.activeCore
          : lifeFrac > 0.3
            ? isReturning
              ? HAT_RETICLE_PALETTE.returnAmber
              : HAT_RETICLE_PALETTE.readyAccent
            : HAT_RETICLE_PALETTE.readyMid;

      if (i > 0) {
        const prev = this.orderedTrail[i - 1];
        ctx.globalAlpha = lifeFrac * 0.56;
        drawSteppedPixelSegment(
          ctx,
          prev.x,
          prev.y,
          pt.x,
          pt.y,
          lifeFrac > 0.5 ? 2 : 1,
          color,
        );
      }

      const rimOffsetX = Math.cos(pt.spinAngleRad) * 6;
      const rimOffsetY = Math.sin(pt.spinAngleRad) * 2;
      const px = snapPixelCoord(pt.x + rimOffsetX);
      const py = snapPixelCoord(pt.y + rimOffsetY);
      const ox = snapPixelCoord(pt.x - rimOffsetX);
      const oy = snapPixelCoord(pt.y - rimOffsetY);
      ctx.globalAlpha = lifeFrac * 0.72;
      ctx.fillStyle = color;
      ctx.fillRect(px, py, 2, 1);
      ctx.fillStyle = HAT_RETICLE_PALETTE.readyLight;
      ctx.fillRect(ox, oy, 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  private renderDeflectRings(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.deflectRings.length; i += 1) {
      const ring = this.deflectRings[i];
      if (!ring.active) {
        continue;
      }
      const t = Math.min(1, ring.ageSec / ring.maxAgeSec);
      const alpha = (1 - t) * 0.92;
      const radius = Math.round(3 + t * 9);
      const cx = snapPixelCoord(ring.x + ring.normalX * 2);
      const cy = snapPixelCoord(ring.y + ring.normalY * 2);
      const color =
        t < 0.35
          ? HAT_RETICLE_PALETTE.activeCore
          : t < 0.7
            ? HAT_RETICLE_PALETTE.activeGold
            : HAT_RETICLE_PALETTE.readyAccent;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = HAT_RETICLE_PALETTE.outline;
      ctx.fillRect(cx - radius - 1, cy - 1, 2, 3);
      ctx.fillRect(cx + radius, cy - 1, 2, 3);
      ctx.fillRect(cx - 1, cy - radius - 1, 3, 2);
      ctx.fillRect(cx - 1, cy + radius, 3, 2);

      ctx.fillStyle = color;
      ctx.fillRect(cx - radius, cy - 1, 1, 2);
      ctx.fillRect(cx + radius, cy - 1, 1, 2);
      ctx.fillRect(cx - 1, cy - radius, 2, 1);
      ctx.fillRect(cx - 1, cy + radius, 2, 1);
      const diag = Math.max(2, Math.round(radius * 0.7));
      ctx.fillRect(cx - diag, cy - diag, 1, 1);
      ctx.fillRect(cx + diag, cy - diag, 1, 1);
      ctx.fillRect(cx - diag, cy + diag, 1, 1);
      ctx.fillRect(cx + diag, cy + diag, 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  private renderMouseAimReticle(
    ctx: CanvasRenderingContext2D,
    context: HatVisualRenderContext,
  ): void {
    const input = context.inputManager;
    if (!input) {
      return;
    }
    const pointer = input.getPointer();
    if (!pointer.hasMoved && !pointer.insideCanvas) {
      return;
    }

    const targetWorld = context.camera
      ? input.getPointerWorld(context.camera)
      : { x: pointer.virtualX, y: pointer.virtualY };
    const mountX = sanitizeFinite(context.hero.x, 0);
    const mountY = sanitizeFinite(context.hero.y, 0) + HAT_MOUNT_OFFSET_Y;
    const dx = targetWorld.x - mountX;
    const dy = targetWorld.y - mountY;
    const dist = Math.hypot(dx, dy);
    const aimDir = normalizeVector2D(dx, dy);

    const isReady = context.hat.state === 'Ready';
    const mainColor = isReady
      ? HAT_RETICLE_PALETTE.readyAccent
      : HAT_RETICLE_PALETTE.activeGold;
    const coreColor = isReady
      ? HAT_RETICLE_PALETTE.readyLight
      : HAT_RETICLE_PALETTE.activeCore;

    if (aimDir.active && dist >= 16) {
      const guideLen = Math.min(dist - 7, HAT_MAX_RANGE);
      ctx.fillStyle = mainColor;
      for (let d = 18; d <= guideLen; d += 18) {
        const gx = snapPixelCoord(mountX + aimDir.x * d);
        const gy = snapPixelCoord(mountY + aimDir.y * d);
        ctx.globalAlpha = isReady ? 0.42 : 0.24;
        ctx.fillRect(gx, gy, 1, 1);
      }
      if (dist > HAT_MAX_RANGE + 8) {
        const capX = snapPixelCoord(mountX + aimDir.x * HAT_MAX_RANGE);
        const capY = snapPixelCoord(mountY + aimDir.y * HAT_MAX_RANGE);
        ctx.globalAlpha = isReady ? 0.52 : 0.3;
        ctx.fillStyle = HAT_RETICLE_PALETTE.outline;
        ctx.fillRect(capX - 2, capY - 2, 4, 4);
        ctx.fillStyle = mainColor;
        ctx.fillRect(capX - 1, capY - 1, 2, 2);
      }
    }

    const rx = snapPixelCoord(targetWorld.x);
    const ry = snapPixelCoord(targetWorld.y);
    const pulse = Math.sin((context.elapsedSec ?? 0) * 6) > 0.45 ? 1 : 0;
    const span = (isReady ? 4 : 3) + pulse;

    ctx.globalAlpha = isReady ? 0.92 : 0.72;
    ctx.fillStyle = HAT_RETICLE_PALETTE.outline;
    // Dark-indigo outline behind corner brackets and center pip
    ctx.fillRect(rx - span - 1, ry - span - 1, 4, 2);
    ctx.fillRect(rx - span - 1, ry - span - 1, 2, 4);
    ctx.fillRect(rx + span - 2, ry - span - 1, 4, 2);
    ctx.fillRect(rx + span, ry - span - 1, 2, 4);
    ctx.fillRect(rx - span - 1, ry + span, 4, 2);
    ctx.fillRect(rx - span - 1, ry + span - 2, 2, 4);
    ctx.fillRect(rx + span - 2, ry + span, 4, 2);
    ctx.fillRect(rx + span, ry + span - 2, 2, 4);
    ctx.fillRect(rx - 1, ry - 1, 3, 3);

    ctx.fillStyle = mainColor;
    ctx.fillRect(rx - span, ry - span, 3, 1);
    ctx.fillRect(rx - span, ry - span, 1, 3);
    ctx.fillRect(rx + span - 2, ry - span, 3, 1);
    ctx.fillRect(rx + span, ry - span, 1, 3);
    ctx.fillRect(rx - span, ry + span, 3, 1);
    ctx.fillRect(rx - span, ry + span - 2, 1, 3);
    ctx.fillRect(rx + span - 2, ry + span, 3, 1);
    ctx.fillRect(rx + span, ry + span - 2, 1, 3);

    ctx.fillStyle = coreColor;
    ctx.fillRect(rx, ry, 1, 1);
    ctx.globalAlpha = 1;
  }
}

export function createHatVisualEffects(
  options?: HatVisualEffectsOptions,
): HatVisualEffects {
  return new HatVisualEffects(options);
}
