import type { CameraBounds } from '../core/Camera';

export const COLLISION_MAX_SUBSTEP_PX = 4;
export const COLLISION_MAX_SUBSTEPS = 64;
export const COLLISION_SEAM_EPSILON = 0.001;
export const COLLISION_CORNER_NUDGE_MAX_PX = 3;
export const COLLISION_ONE_WAY_SNAP_TOLERANCE_PX = 3;
export const COLLISION_GROUND_PROBE_PX = 1.5;
export const COLLISION_SLOPE_ASCENT_TOLERANCE_PX = 4;
export const COLLISION_SLOPE_STEP_DOWN_BASE_PX = 4;
export const COLLISION_DROP_THROUGH_DURATION_SEC = 0.22;

export interface CollisionRect {
  readonly id?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly isOneWay?: boolean;
  readonly isAncientProtected?: boolean;
  readonly slopeLeftHeight?: number;
  readonly slopeRightHeight?: number;
  readonly deltaX?: number;
  readonly deltaY?: number;
}

export interface TileCollisionProvider {
  querySolidRects(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    outRects: CollisionRect[],
  ): void;
}

export interface CollisionQueryInput {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dt: number;
  halfWidth: number;
  halfHeight: number;
  wasGrounded: boolean;
  groundedPlatformId?: string | null;
  skipGroundSnap?: boolean;
  dropThroughActive?: boolean;
  dropThroughPlatformId?: string | null;
  staticColliders?: readonly CollisionRect[];
  tileProvider?: TileCollisionProvider | null;
  worldBounds?: CameraBounds | null;
}

export interface CollisionResult {
  x: number;
  y: number;
  vx: number;
  vy: number;
  preImpactVx: number;
  preImpactVy: number;
  grounded: boolean;
  landed: boolean;
  hitFloor: boolean;
  hitCeiling: boolean;
  hitWallLeft: boolean;
  hitWallRight: boolean;
  cornerNudgedX: number;
  cornerNudgedY: number;
  onOneWay: boolean;
  onSlope: boolean;
  slopeDir: -1 | 0 | 1;
  groundPad: CollisionRect | null;
  substeps: number;
}

interface GroundProbeHit {
  surfaceY: number;
  rect: CollisionRect;
  isSlope: boolean;
  slopeDir: -1 | 0 | 1;
}

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function isValidCollisionRect(rect: CollisionRect): boolean {
  return (
    Number.isFinite(rect.x) &&
    Number.isFinite(rect.y) &&
    Number.isFinite(rect.width) &&
    Number.isFinite(rect.height) &&
    rect.width > 0 &&
    rect.height > 0
  );
}

export function isSlopeRect(rect: CollisionRect): boolean {
  return (
    typeof rect.slopeLeftHeight === 'number' ||
    typeof rect.slopeRightHeight === 'number'
  );
}

export function getSlopeHeights(rect: CollisionRect): { left: number; right: number } {
  return {
    left: clampValue(sanitizeFinite(rect.slopeLeftHeight, 0), 0, rect.height),
    right: clampValue(sanitizeFinite(rect.slopeRightHeight, 0), 0, rect.height),
  };
}

export function getSlopeDirection(rect: CollisionRect): -1 | 0 | 1 {
  if (!isSlopeRect(rect)) {
    return 0;
  }
  const { left, right } = getSlopeHeights(rect);
  if (right > left + COLLISION_SEAM_EPSILON) {
    return 1;
  }
  if (left > right + COLLISION_SEAM_EPSILON) {
    return -1;
  }
  return 0;
}

export function getSlopeSurfaceY(rect: CollisionRect, worldX: number): number {
  const { left, right } = getSlopeHeights(rect);
  const localT = clampValue((worldX - rect.x) / rect.width, 0, 1);
  const slopeH = left + (right - left) * localT;
  return rect.y + rect.height - slopeH;
}

export function rectsOverlapAabb(
  ax: number,
  ay: number,
  aHalfW: number,
  aHalfH: number,
  rect: CollisionRect,
  epsilon = COLLISION_SEAM_EPSILON,
): boolean {
  return (
    ax + aHalfW > rect.x + epsilon &&
    ax - aHalfW < rect.x + rect.width - epsilon &&
    ay + aHalfH > rect.y + epsilon &&
    ay - aHalfH < rect.y + rect.height - epsilon
  );
}

function isOneWayIgnored(
  rect: CollisionRect,
  dropThroughActive: boolean,
  dropThroughPlatformId: string | null,
): boolean {
  if (!rect.isOneWay || !dropThroughActive) {
    return false;
  }
  if (!dropThroughPlatformId || !rect.id) {
    return true;
  }
  return rect.id === dropThroughPlatformId;
}

export class CollisionSolver {
  private readonly scratchRects: CollisionRect[] = [];

  public resolveMovement(input: CollisionQueryInput): CollisionResult {
    const halfW = Math.max(0.5, sanitizeFinite(input.halfWidth, 6));
    const halfH = Math.max(0.5, sanitizeFinite(input.halfHeight, 7));
    const dt = Math.max(0, sanitizeFinite(input.dt, 0));
    const dropThroughActive = Boolean(input.dropThroughActive);
    const dropThroughPlatformId = input.dropThroughPlatformId ?? null;
    const worldBounds = input.worldBounds ?? null;

    let x = sanitizeFinite(input.x, 0);
    let y = sanitizeFinite(input.y, 0);
    let vx = sanitizeFinite(input.vx, 0);
    let vy = sanitizeFinite(input.vy, 0);
    const preImpactVx = vx;
    const preImpactVy = vy;

    const colliders = this.collectNearbyRects(
      x,
      y,
      vx * dt,
      vy * dt,
      halfW,
      halfH,
      input.staticColliders,
      input.tileProvider,
    );

    let hitFloor = false;
    let hitCeiling = false;
    let hitWallLeft = false;
    let hitWallRight = false;
    let cornerNudgedX = 0;
    let cornerNudgedY = 0;
    let groundPad: CollisionRect | null = null;
    let onSlope = false;
    let slopeDir: -1 | 0 | 1 = 0;

    if (
      input.wasGrounded &&
      !input.skipGroundSnap &&
      input.groundedPlatformId
    ) {
      const platform = this.findRectById(colliders, input.groundedPlatformId);
      if (platform) {
        const carryDx = sanitizeFinite(platform.deltaX, 0);
        const carryDy = sanitizeFinite(platform.deltaY, 0);
        if (carryDx !== 0) {
          const carryXStep = this.resolveXAxisStep(
            x,
            y,
            carryDx,
            halfW,
            halfH,
            colliders,
            worldBounds,
          );
          x = carryXStep.x;
          y = carryXStep.y;
          cornerNudgedY += carryXStep.nudgedY;
        }
        if (carryDy !== 0) {
          const carryYStep = this.resolveYAxisStep(
            x,
            y,
            carryDy,
            halfW,
            halfH,
            colliders,
            worldBounds,
            dropThroughActive,
            dropThroughPlatformId,
          );
          x = carryYStep.x;
          y = carryYStep.y;
          cornerNudgedX += carryYStep.nudgedX;
        }
      }
    }

    const totalDx = vx * dt;
    const totalDy = vy * dt;
    const maxDisp = Math.max(Math.abs(totalDx), Math.abs(totalDy));
    const steps = Math.min(
      COLLISION_MAX_SUBSTEPS,
      Math.max(1, Math.ceil(maxDisp / COLLISION_MAX_SUBSTEP_PX)),
    );
    let subDx = totalDx / steps;
    let subDy = totalDy / steps;

    for (let stepIdx = 0; stepIdx < steps; stepIdx += 1) {
      if (subDx !== 0) {
        const xRes = this.resolveXAxisStep(
          x,
          y,
          subDx,
          halfW,
          halfH,
          colliders,
          worldBounds,
        );
        x = xRes.x;
        y = xRes.y;
        cornerNudgedY += xRes.nudgedY;
        if (xRes.hitLeft) {
          hitWallLeft = true;
          vx = 0;
          subDx = 0;
        } else if (xRes.hitRight) {
          hitWallRight = true;
          vx = 0;
          subDx = 0;
        }
      }

      if (subDy !== 0) {
        const yRes = this.resolveYAxisStep(
          x,
          y,
          subDy,
          halfW,
          halfH,
          colliders,
          worldBounds,
          dropThroughActive,
          dropThroughPlatformId,
        );
        x = yRes.x;
        y = yRes.y;
        cornerNudgedX += yRes.nudgedX;
        if (yRes.hitFloor) {
          hitFloor = true;
          vy = 0;
          subDy = 0;
          if (yRes.floorRect) {
            groundPad = yRes.floorRect;
            onSlope = yRes.isSlope;
            slopeDir = yRes.slopeDir;
          }
        } else if (yRes.hitCeiling) {
          hitCeiling = true;
          vy = 0;
          subDy = 0;
        }
      }

      if (subDx === 0 && subDy === 0) {
        break;
      }
    }

    let grounded = false;
    if (vy >= 0 && !input.skipGroundSnap) {
      const stepDownLimit = input.wasGrounded
        ? Math.max(
            COLLISION_GROUND_PROBE_PX,
            COLLISION_SLOPE_STEP_DOWN_BASE_PX + Math.abs(totalDx) * 1.15,
          )
        : COLLISION_GROUND_PROBE_PX;
      const stepUpLimit = input.wasGrounded
        ? Math.max(2, COLLISION_SLOPE_ASCENT_TOLERANCE_PX)
        : COLLISION_SEAM_EPSILON;
      const probe = this.probeGroundSupport(
        x,
        y,
        halfW,
        halfH,
        colliders,
        stepDownLimit,
        stepUpLimit,
        dropThroughActive,
        dropThroughPlatformId,
        input.wasGrounded,
      );
      if (probe) {
        y = probe.surfaceY - halfH;
        vy = 0;
        grounded = true;
        groundPad = probe.rect;
        onSlope = probe.isSlope;
        slopeDir = probe.slopeDir;
      }
    }

    if (!grounded && hitFloor && vy >= 0 && !input.skipGroundSnap) {
      grounded = true;
    }

    const landed = grounded && !input.wasGrounded;
    const onOneWay = Boolean(grounded && groundPad?.isOneWay);

    return {
      x: x === 0 ? 0 : x,
      y: y === 0 ? 0 : y,
      vx: vx === 0 ? 0 : vx,
      vy: vy === 0 ? 0 : vy,
      preImpactVx,
      preImpactVy,
      grounded,
      landed,
      hitFloor,
      hitCeiling,
      hitWallLeft,
      hitWallRight,
      cornerNudgedX,
      cornerNudgedY,
      onOneWay,
      onSlope,
      slopeDir,
      groundPad,
      substeps: steps,
    };
  }

  private collectNearbyRects(
    x: number,
    y: number,
    dx: number,
    dy: number,
    halfW: number,
    halfH: number,
    staticColliders: readonly CollisionRect[] | undefined,
    tileProvider: TileCollisionProvider | null | undefined,
  ): CollisionRect[] {
    this.scratchRects.length = 0;
    const margin = 32;
    const minX = Math.min(x, x + dx) - halfW - margin;
    const maxX = Math.max(x, x + dx) + halfW + margin;
    const minY = Math.min(y, y + dy) - halfH - margin;
    const maxY = Math.max(y, y + dy) + halfH + margin;

    if (staticColliders) {
      for (let i = 0; i < staticColliders.length; i += 1) {
        const rect = staticColliders[i];
        if (isValidCollisionRect(rect)) {
          this.scratchRects.push(rect);
        }
      }
    }

    if (tileProvider) {
      const beforeLen = this.scratchRects.length;
      tileProvider.querySolidRects(minX, minY, maxX, maxY, this.scratchRects);
      for (let i = this.scratchRects.length - 1; i >= beforeLen; i -= 1) {
        if (!isValidCollisionRect(this.scratchRects[i])) {
          this.scratchRects.splice(i, 1);
        }
      }
    }

    return this.scratchRects;
  }

  private findRectById(
    colliders: readonly CollisionRect[],
    id: string,
  ): CollisionRect | null {
    for (let i = 0; i < colliders.length; i += 1) {
      if (colliders[i].id === id) {
        return colliders[i];
      }
    }
    return null;
  }

  private resolveXAxisStep(
    startX: number,
    startY: number,
    stepDx: number,
    halfW: number,
    halfH: number,
    colliders: readonly CollisionRect[],
    worldBounds: CameraBounds | null,
  ): {
    x: number;
    y: number;
    hitLeft: boolean;
    hitRight: boolean;
    nudgedY: number;
  } {
    const prevLeft = startX - halfW;
    const prevRight = startX + halfW;
    const nextX = startX + stepDx;
    const nextLeft = nextX - halfW;
    const nextRight = nextX + halfW;
    const top = startY - halfH;
    const bottom = startY + halfH;
    const approachTol = Math.max(0.5, Math.abs(stepDx) + 0.05);

    let hit = false;
    let clampX = nextX;
    let minYHit = Number.POSITIVE_INFINITY;
    let maxYHit = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < colliders.length; i += 1) {
      const rect = colliders[i];
      if (rect.isOneWay) {
        continue;
      }
      if (bottom <= rect.y + COLLISION_SEAM_EPSILON || top >= rect.y + rect.height - COLLISION_SEAM_EPSILON) {
        continue;
      }

      if (isSlopeRect(rect)) {
        const { left, right } = getSlopeHeights(rect);
        if (stepDx > 0) {
          const leftSurfaceY = rect.y + rect.height - left;
          if (
            bottom > leftSurfaceY + COLLISION_SLOPE_ASCENT_TOLERANCE_PX &&
            nextRight > rect.x &&
            prevRight <= rect.x + approachTol
          ) {
            hit = true;
            clampX = Math.min(clampX, rect.x - halfW);
            minYHit = Math.min(minYHit, leftSurfaceY);
            maxYHit = Math.max(maxYHit, rect.y + rect.height);
          }
        } else if (stepDx < 0) {
          const rightSurfaceY = rect.y + rect.height - right;
          const rectRight = rect.x + rect.width;
          if (
            bottom > rightSurfaceY + COLLISION_SLOPE_ASCENT_TOLERANCE_PX &&
            nextLeft < rectRight &&
            prevLeft >= rectRight - approachTol
          ) {
            hit = true;
            clampX = Math.max(clampX, rectRight + halfW);
            minYHit = Math.min(minYHit, rightSurfaceY);
            maxYHit = Math.max(maxYHit, rect.y + rect.height);
          }
        }
        continue;
      }

      const rectRight = rect.x + rect.width;
      if (stepDx > 0) {
        if (nextRight > rect.x && prevRight <= rect.x + approachTol) {
          hit = true;
          clampX = Math.min(clampX, rect.x - halfW);
          minYHit = Math.min(minYHit, rect.y);
          maxYHit = Math.max(maxYHit, rect.y + rect.height);
        }
      } else if (stepDx < 0) {
        if (nextLeft < rectRight && prevLeft >= rectRight - approachTol) {
          hit = true;
          clampX = Math.max(clampX, rectRight + halfW);
          minYHit = Math.min(minYHit, rect.y);
          maxYHit = Math.max(maxYHit, rect.y + rect.height);
        }
      }
    }

    if (!hit) {
      return { x: nextX, y: startY, hitLeft: false, hitRight: false, nudgedY: 0 };
    }

    const bottomCornerOverlap = bottom - minYHit;
    if (
      bottomCornerOverlap > COLLISION_SEAM_EPSILON &&
      bottomCornerOverlap <= COLLISION_CORNER_NUDGE_MAX_PX
    ) {
      const nudgedY = minYHit - halfH;
      if (!this.hasSolidOverlap(nextX, nudgedY, halfW, halfH, colliders, worldBounds)) {
        return {
          x: nextX,
          y: nudgedY,
          hitLeft: false,
          hitRight: false,
          nudgedY: nudgedY - startY,
        };
      }
    }

    const topCornerOverlap = maxYHit - top;
    if (
      topCornerOverlap > COLLISION_SEAM_EPSILON &&
      topCornerOverlap <= COLLISION_CORNER_NUDGE_MAX_PX
    ) {
      const nudgedY = maxYHit + halfH;
      if (!this.hasSolidOverlap(nextX, nudgedY, halfW, halfH, colliders, worldBounds)) {
        return {
          x: nextX,
          y: nudgedY,
          hitLeft: false,
          hitRight: false,
          nudgedY: nudgedY - startY,
        };
      }
    }

    return {
      x: clampX,
      y: startY,
      hitLeft: stepDx < 0,
      hitRight: stepDx > 0,
      nudgedY: 0,
    };
  }

  private resolveYAxisStep(
    startX: number,
    startY: number,
    stepDy: number,
    halfW: number,
    halfH: number,
    colliders: readonly CollisionRect[],
    worldBounds: CameraBounds | null,
    dropThroughActive: boolean,
    dropThroughPlatformId: string | null,
  ): {
    x: number;
    y: number;
    hitFloor: boolean;
    hitCeiling: boolean;
    nudgedX: number;
    floorRect: CollisionRect | null;
    isSlope: boolean;
    slopeDir: -1 | 0 | 1;
  } {
    const left = startX - halfW;
    const right = startX + halfW;
    const prevTop = startY - halfH;
    const prevBottom = startY + halfH;
    const nextY = startY + stepDy;
    const nextTop = nextY - halfH;
    const nextBottom = nextY + halfH;
    const approachTol = Math.max(0.5, Math.abs(stepDy) + 0.05);

    if (stepDy > 0) {
      let bestFloorY = Number.POSITIVE_INFINITY;
      let bestRect: CollisionRect | null = null;
      let bestIsSlope = false;
      let bestSlopeDir: -1 | 0 | 1 = 0;

      for (let i = 0; i < colliders.length; i += 1) {
        const rect = colliders[i];
        if (isOneWayIgnored(rect, dropThroughActive, dropThroughPlatformId)) {
          continue;
        }
        if (
          right <= rect.x + COLLISION_SEAM_EPSILON ||
          left >= rect.x + rect.width - COLLISION_SEAM_EPSILON
        ) {
          continue;
        }

        if (isSlopeRect(rect)) {
          if (startX < rect.x - COLLISION_SEAM_EPSILON || startX > rect.x + rect.width + COLLISION_SEAM_EPSILON) {
            continue;
          }
          const surfaceY = getSlopeSurfaceY(rect, startX);
          if (
            nextBottom >= surfaceY &&
            prevBottom <= surfaceY + Math.max(COLLISION_SLOPE_ASCENT_TOLERANCE_PX, approachTol) &&
            surfaceY < bestFloorY
          ) {
            bestFloorY = surfaceY;
            bestRect = rect;
            bestIsSlope = true;
            bestSlopeDir = getSlopeDirection(rect);
          }
          continue;
        }

        const tol = rect.isOneWay
          ? COLLISION_ONE_WAY_SNAP_TOLERANCE_PX
          : approachTol;
        if (nextBottom > rect.y && prevBottom <= rect.y + tol && rect.y < bestFloorY) {
          bestFloorY = rect.y;
          bestRect = rect;
          bestIsSlope = false;
          bestSlopeDir = 0;
        }
      }

      if (bestRect !== null) {
        return {
          x: startX,
          y: bestFloorY - halfH,
          hitFloor: true,
          hitCeiling: false,
          nudgedX: 0,
          floorRect: bestRect,
          isSlope: bestIsSlope,
          slopeDir: bestSlopeDir,
        };
      }
      return {
        x: startX,
        y: nextY,
        hitFloor: false,
        hitCeiling: false,
        nudgedX: 0,
        floorRect: null,
        isSlope: false,
        slopeDir: 0,
      };
    }

    let hit = false;
    let bestCeilingY = Number.NEGATIVE_INFINITY;
    let minXHit = Number.POSITIVE_INFINITY;
    let maxXHit = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < colliders.length; i += 1) {
      const rect = colliders[i];
      if (rect.isOneWay) {
        continue;
      }
      if (
        right <= rect.x + COLLISION_SEAM_EPSILON ||
        left >= rect.x + rect.width - COLLISION_SEAM_EPSILON
      ) {
        continue;
      }
      const rectBottom = rect.y + rect.height;
      if (nextTop < rectBottom && prevTop >= rectBottom - approachTol) {
        hit = true;
        bestCeilingY = Math.max(bestCeilingY, rectBottom);
        minXHit = Math.min(minXHit, rect.x);
        maxXHit = Math.max(maxXHit, rect.x + rect.width);
      }
    }

    if (!hit) {
      return {
        x: startX,
        y: nextY,
        hitFloor: false,
        hitCeiling: false,
        nudgedX: 0,
        floorRect: null,
        isSlope: false,
        slopeDir: 0,
      };
    }

    const leftCornerOverlap = right - minXHit;
    if (
      leftCornerOverlap > COLLISION_SEAM_EPSILON &&
      leftCornerOverlap <= COLLISION_CORNER_NUDGE_MAX_PX
    ) {
      const nudgedX = minXHit - halfW;
      if (!this.hasSolidOverlap(nudgedX, nextY, halfW, halfH, colliders, worldBounds)) {
        return {
          x: nudgedX,
          y: nextY,
          hitFloor: false,
          hitCeiling: false,
          nudgedX: nudgedX - startX,
          floorRect: null,
          isSlope: false,
          slopeDir: 0,
        };
      }
    }

    const rightCornerOverlap = maxXHit - left;
    if (
      rightCornerOverlap > COLLISION_SEAM_EPSILON &&
      rightCornerOverlap <= COLLISION_CORNER_NUDGE_MAX_PX
    ) {
      const nudgedX = maxXHit + halfW;
      if (!this.hasSolidOverlap(nudgedX, nextY, halfW, halfH, colliders, worldBounds)) {
        return {
          x: nudgedX,
          y: nextY,
          hitFloor: false,
          hitCeiling: false,
          nudgedX: nudgedX - startX,
          floorRect: null,
          isSlope: false,
          slopeDir: 0,
        };
      }
    }

    return {
      x: startX,
      y: bestCeilingY + halfH,
      hitFloor: false,
      hitCeiling: true,
      nudgedX: 0,
      floorRect: null,
      isSlope: false,
      slopeDir: 0,
    };
  }

  private probeGroundSupport(
    x: number,
    y: number,
    halfW: number,
    halfH: number,
    colliders: readonly CollisionRect[],
    stepDownLimit: number,
    stepUpLimit: number,
    dropThroughActive: boolean,
    dropThroughPlatformId: string | null,
    wasGrounded: boolean,
  ): GroundProbeHit | null {
    const left = x - halfW;
    const right = x + halfW;
    const bottom = y + halfH;
    let bestHit: GroundProbeHit | null = null;

    for (let i = 0; i < colliders.length; i += 1) {
      const rect = colliders[i];
      if (isOneWayIgnored(rect, dropThroughActive, dropThroughPlatformId)) {
        continue;
      }
      if (
        right <= rect.x + COLLISION_SEAM_EPSILON ||
        left >= rect.x + rect.width - COLLISION_SEAM_EPSILON
      ) {
        continue;
      }

      if (isSlopeRect(rect)) {
        if (x < rect.x - COLLISION_SEAM_EPSILON || x > rect.x + rect.width + COLLISION_SEAM_EPSILON) {
          continue;
        }
        const surfaceY = getSlopeSurfaceY(rect, x);
        const delta = surfaceY - bottom;
        if (delta >= -stepUpLimit && delta <= stepDownLimit) {
          if (!bestHit || surfaceY < bestHit.surfaceY) {
            bestHit = {
              surfaceY,
              rect,
              isSlope: true,
              slopeDir: getSlopeDirection(rect),
            };
          }
        }
        continue;
      }

      const delta = rect.y - bottom;
      const upTol = rect.isOneWay && !wasGrounded ? COLLISION_SEAM_EPSILON : stepUpLimit;
      if (delta >= -upTol && delta <= stepDownLimit) {
        if (!bestHit || rect.y < bestHit.surfaceY) {
          bestHit = {
            surfaceY: rect.y,
            rect,
            isSlope: false,
            slopeDir: 0,
          };
        }
      }
    }

    return bestHit;
  }

  private hasSolidOverlap(
    cx: number,
    cy: number,
    halfW: number,
    halfH: number,
    colliders: readonly CollisionRect[],
    worldBounds: CameraBounds | null,
  ): boolean {
    if (worldBounds) {
      if (
        cx - halfW < worldBounds.minX - COLLISION_SEAM_EPSILON ||
        cx + halfW > worldBounds.maxX + COLLISION_SEAM_EPSILON ||
        cy - halfH < worldBounds.minY - COLLISION_SEAM_EPSILON ||
        cy + halfH > worldBounds.maxY + COLLISION_SEAM_EPSILON
      ) {
        return true;
      }
    }

    const left = cx - halfW;
    const right = cx + halfW;
    const top = cy - halfH;
    const bottom = cy + halfH;

    for (let i = 0; i < colliders.length; i += 1) {
      const rect = colliders[i];
      if (rect.isOneWay) {
        continue;
      }
      if (
        right <= rect.x + COLLISION_SEAM_EPSILON ||
        left >= rect.x + rect.width - COLLISION_SEAM_EPSILON ||
        bottom <= rect.y + COLLISION_SEAM_EPSILON ||
        top >= rect.y + rect.height - COLLISION_SEAM_EPSILON
      ) {
        continue;
      }
      if (isSlopeRect(rect)) {
        const surfaceY = getSlopeSurfaceY(rect, cx);
        if (bottom <= surfaceY + COLLISION_SEAM_EPSILON) {
          continue;
        }
      }
      return true;
    }
    return false;
  }
}

export function createCollisionSolver(): CollisionSolver {
  return new CollisionSolver();
}
