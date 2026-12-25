import type { CameraBounds } from '../core/Camera';
import { VECTOR_ZERO_EPSILON, normalizeVector2D } from '../core/InputVector';
import {
  getSlopeHeights,
  getSlopeSurfaceY,
  isSlopeRect,
  isValidCollisionRect,
} from '../physics/CollisionSolver';
import type { CollisionRect } from '../physics/CollisionSolver';

export const HAT_WALL_SWEEP_MAX_STEP_PX = 3;
export const HAT_WALL_NORMAL_DOT_THRESHOLD = -1e-4;
export const HAT_RETURN_CURVE_RATE_BASE = 14;
export const HAT_RETURN_CURVE_RATE_ACCEL = 36;
export const HAT_RETURN_CURVE_LOCK_DIST = 36;
export const HAT_RETURN_CURVE_MAX_SEC = 0.28;
export const HAT_RETURN_SLIDE_MAX_ELAPSED_SEC = 0.35;

export type HatDeflectionSource =
  | 'none'
  | 'wall'
  | 'slope'
  | 'worldBounds'
  | 'target';

export interface HatWallSweepInput {
  startX: number;
  startY: number;
  dirX: number;
  dirY: number;
  stepDistance: number;
  radius: number;
  colliders: readonly CollisionRect[];
  worldBounds?: CameraBounds | null;
}

export interface HatWallSweepResult {
  hit: boolean;
  x: number;
  y: number;
  traveled: number;
  normalX: number;
  normalY: number;
  contactX: number;
  contactY: number;
  source: HatDeflectionSource;
}

export interface HatReturnSteerInput {
  currentVx: number;
  currentVy: number;
  hatX: number;
  hatY: number;
  mountX: number;
  mountY: number;
  returnSpeed: number;
  dt: number;
  stateElapsedSec: number;
  flightElapsedSec: number;
  curveActive: boolean;
  fallbackDirX?: number;
  fallbackDirY?: number;
}

export interface HatReturnSteerResult {
  vx: number;
  vy: number;
  curveActive: boolean;
}

interface CircleShapeHit {
  hit: boolean;
  normalX: number;
  normalY: number;
  penetration: number;
  contactX: number;
  contactY: number;
}

const NO_SHAPE_HIT: CircleShapeHit = {
  hit: false,
  normalX: 0,
  normalY: 0,
  penetration: 0,
  contactX: 0,
  contactY: 0,
};

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { x: number; y: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-8) {
    return { x: ax, y: ay };
  }
  const t = clampValue(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  return {
    x: ax + dx * t,
    y: ay + dy * t,
  };
}

function testCircleVsAabb(
  cx: number,
  cy: number,
  radius: number,
  rect: CollisionRect,
): CircleShapeHit {
  const rx1 = rect.x;
  const rx2 = rect.x + rect.width;
  const ry1 = rect.y;
  const ry2 = rect.y + rect.height;

  const qx = clampValue(cx, rx1, rx2);
  const qy = clampValue(cy, ry1, ry2);
  const dx = cx - qx;
  const dy = cy - qy;
  const distSq = dx * dx + dy * dy;

  if (distSq > 1e-8) {
    if (distSq >= radius * radius) {
      return NO_SHAPE_HIT;
    }
    const dist = Math.sqrt(distSq);
    return {
      hit: true,
      normalX: dx / dist,
      normalY: dy / dist,
      penetration: radius - dist,
      contactX: qx,
      contactY: qy,
    };
  }

  const penLeft = cx - rx1;
  const penRight = rx2 - cx;
  const penTop = cy - ry1;
  const penBottom = ry2 - cy;
  const minPen = Math.min(penLeft, penRight, penTop, penBottom);

  if (minPen === penLeft) {
    return {
      hit: true,
      normalX: -1,
      normalY: 0,
      penetration: penLeft + radius,
      contactX: rx1,
      contactY: cy,
    };
  }
  if (minPen === penRight) {
    return {
      hit: true,
      normalX: 1,
      normalY: 0,
      penetration: penRight + radius,
      contactX: rx2,
      contactY: cy,
    };
  }
  if (minPen === penTop) {
    return {
      hit: true,
      normalX: 0,
      normalY: -1,
      penetration: penTop + radius,
      contactX: cx,
      contactY: ry1,
    };
  }
  return {
    hit: true,
    normalX: 0,
    normalY: 1,
    penetration: penBottom + radius,
    contactX: cx,
    contactY: ry2,
  };
}

function testCircleVsSlope(
  cx: number,
  cy: number,
  radius: number,
  rect: CollisionRect,
): CircleShapeHit {
  const rx1 = rect.x;
  const rx2 = rect.x + rect.width;
  const ry1 = rect.y;
  const ry2 = rect.y + rect.height;
  if (
    cx + radius <= rx1 ||
    cx - radius >= rx2 ||
    cy + radius <= ry1 ||
    cy - radius >= ry2
  ) {
    return NO_SHAPE_HIT;
  }

  const { left, right } = getSlopeHeights(rect);
  const p0x = rx1;
  const p0y = ry2 - left;
  const p1x = rx2;
  const p1y = ry2 - right;

  const slopeClosest = closestPointOnSegment(cx, cy, p0x, p0y, p1x, p1y);
  const slopeNormRaw = normalizeVector2D(p1y - p0y, -(p1x - p0x));
  const slopeNorm = slopeNormRaw.active
    ? { x: slopeNormRaw.x, y: slopeNormRaw.y }
    : { x: 0, y: -1 };

  const clampedX = clampValue(cx, rx1, rx2);
  const surfaceY = getSlopeSurfaceY(rect, clampedX);
  const insideSlope =
    cx >= rx1 &&
    cx <= rx2 &&
    cy >= surfaceY &&
    cy <= ry2;

  if (insideSlope) {
    const distSlope = Math.hypot(cx - slopeClosest.x, cy - slopeClosest.y);
    const distBottom = ry2 - cy;
    const distLeft = left > 0 ? cx - rx1 : Number.POSITIVE_INFINITY;
    const distRight = right > 0 ? rx2 - cx : Number.POSITIVE_INFINITY;
    const minDist = Math.min(distSlope, distBottom, distLeft, distRight);
    if (minDist === distSlope) {
      return {
        hit: true,
        normalX: slopeNorm.x,
        normalY: slopeNorm.y,
        penetration: distSlope + radius,
        contactX: slopeClosest.x,
        contactY: slopeClosest.y,
      };
    }
    if (minDist === distBottom) {
      return {
        hit: true,
        normalX: 0,
        normalY: 1,
        penetration: distBottom + radius,
        contactX: cx,
        contactY: ry2,
      };
    }
    if (minDist === distLeft) {
      return {
        hit: true,
        normalX: -1,
        normalY: 0,
        penetration: distLeft + radius,
        contactX: rx1,
        contactY: cy,
      };
    }
    return {
      hit: true,
      normalX: 1,
      normalY: 0,
      penetration: distRight + radius,
      contactX: rx2,
      contactY: cy,
    };
  }

  const candidates: Array<{ x: number; y: number }> = [
    slopeClosest,
    closestPointOnSegment(cx, cy, rx1, ry2, rx2, ry2),
  ];
  if (left > 0.5) {
    candidates.push(closestPointOnSegment(cx, cy, rx1, p0y, rx1, ry2));
  }
  if (right > 0.5) {
    candidates.push(closestPointOnSegment(cx, cy, rx2, p1y, rx2, ry2));
  }

  let bestDistSq = radius * radius;
  let bestPoint: { x: number; y: number } | null = null;
  for (let i = 0; i < candidates.length; i += 1) {
    const c = candidates[i];
    const dx = cx - c.x;
    const dy = cy - c.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestPoint = c;
    }
  }

  if (!bestPoint) {
    return NO_SHAPE_HIT;
  }

  const dist = Math.sqrt(bestDistSq);
  if (dist > 1e-6) {
    return {
      hit: true,
      normalX: (cx - bestPoint.x) / dist,
      normalY: (cy - bestPoint.y) / dist,
      penetration: radius - dist,
      contactX: bestPoint.x,
      contactY: bestPoint.y,
    };
  }
  return {
    hit: true,
    normalX: slopeNorm.x,
    normalY: slopeNorm.y,
    penetration: radius,
    contactX: bestPoint.x,
    contactY: bestPoint.y,
  };
}

function clampWithinWorldBounds(
  x: number,
  y: number,
  radius: number,
  bounds: CameraBounds | null | undefined,
): { x: number; y: number } {
  if (!bounds) {
    return { x, y };
  }
  const minX = bounds.minX + radius;
  const maxX = Math.max(minX, bounds.maxX - radius);
  const minY = bounds.minY + radius;
  const maxY = Math.max(minY, bounds.maxY - radius);
  return {
    x: clampValue(x, minX, maxX),
    y: clampValue(y, minY, maxY),
  };
}

export function findHatWallDeflection(
  input: HatWallSweepInput,
): HatWallSweepResult {
  const startX = sanitizeFinite(input.startX, 0);
  const startY = sanitizeFinite(input.startY, 0);
  const dir = normalizeVector2D(input.dirX, input.dirY);
  const stepDistance = Math.max(0, sanitizeFinite(input.stepDistance, 0));
  const radius = Math.max(1, sanitizeFinite(input.radius, 7));
  const worldBounds = input.worldBounds ?? null;

  if (!dir.active || stepDistance <= VECTOR_ZERO_EPSILON) {
    return {
      hit: false,
      x: startX,
      y: startY,
      traveled: 0,
      normalX: 0,
      normalY: 0,
      contactX: startX,
      contactY: startY,
      source: 'none',
    };
  }

  const substeps = Math.max(1, Math.ceil(stepDistance / HAT_WALL_SWEEP_MAX_STEP_PX));
  const subStepDist = stepDistance / substeps;
  let curX = startX;
  let curY = startY;

  for (let s = 0; s < substeps; s += 1) {
    let nextX = curX + dir.x * subStepDist;
    let nextY = curY + dir.y * subStepDist;

    let bestHit: CircleShapeHit = NO_SHAPE_HIT;
    let bestSource: HatDeflectionSource = 'none';

    for (let i = 0; i < input.colliders.length; i += 1) {
      const rect = input.colliders[i];
      if (!isValidCollisionRect(rect) || rect.isOneWay) {
        continue;
      }
      const slope = isSlopeRect(rect);
      const hit = slope
        ? testCircleVsSlope(nextX, nextY, radius, rect)
        : testCircleVsAabb(nextX, nextY, radius, rect);
      if (!hit.hit) {
        continue;
      }
      const dot = dir.x * hit.normalX + dir.y * hit.normalY;
      if (dot >= HAT_WALL_NORMAL_DOT_THRESHOLD) {
        continue;
      }
      if (hit.penetration > bestHit.penetration) {
        bestHit = hit;
        bestSource = slope ? 'slope' : 'wall';
      }
    }

    if (worldBounds) {
      const minX = worldBounds.minX + radius;
      const maxX = Math.max(minX, worldBounds.maxX - radius);
      const minY = worldBounds.minY + radius;
      const maxY = Math.max(minY, worldBounds.maxY - radius);

      if (nextX < minX && dir.x < 0) {
        const pen = minX - nextX;
        if (pen >= bestHit.penetration) {
          bestHit = {
            hit: true,
            normalX: 1,
            normalY: 0,
            penetration: pen,
            contactX: worldBounds.minX,
            contactY: nextY,
          };
          bestSource = 'worldBounds';
        }
      } else if (nextX > maxX && dir.x > 0) {
        const pen = nextX - maxX;
        if (pen >= bestHit.penetration) {
          bestHit = {
            hit: true,
            normalX: -1,
            normalY: 0,
            penetration: pen,
            contactX: worldBounds.maxX,
            contactY: nextY,
          };
          bestSource = 'worldBounds';
        }
      }

      if (nextY < minY && dir.y < 0) {
        const pen = minY - nextY;
        if (pen >= bestHit.penetration) {
          bestHit = {
            hit: true,
            normalX: 0,
            normalY: 1,
            penetration: pen,
            contactX: nextX,
            contactY: worldBounds.minY,
          };
          bestSource = 'worldBounds';
        }
      } else if (nextY > maxY && dir.y > 0) {
        const pen = nextY - maxY;
        if (pen >= bestHit.penetration) {
          bestHit = {
            hit: true,
            normalX: 0,
            normalY: -1,
            penetration: pen,
            contactX: nextX,
            contactY: worldBounds.maxY,
          };
          bestSource = 'worldBounds';
        }
      }
    }

    if (bestHit.hit) {
      nextX += bestHit.normalX * bestHit.penetration;
      nextY += bestHit.normalY * bestHit.penetration;
      const bounded = clampWithinWorldBounds(nextX, nextY, radius, worldBounds);
      const projDist = clampValue(
        (bounded.x - startX) * dir.x + (bounded.y - startY) * dir.y,
        0,
        stepDistance,
      );
      return {
        hit: true,
        x: bounded.x,
        y: bounded.y,
        traveled: projDist,
        normalX: bestHit.normalX,
        normalY: bestHit.normalY,
        contactX: bestHit.contactX,
        contactY: bestHit.contactY,
        source: bestSource,
      };
    }

    curX = nextX;
    curY = nextY;
  }

  return {
    hit: false,
    x: curX,
    y: curY,
    traveled: stepDistance,
    normalX: 0,
    normalY: 0,
    contactX: curX,
    contactY: curY,
    source: 'none',
  };
}

export function computeHatDeflectedReturnDirection(
  dirX: number,
  dirY: number,
  normalX: number,
  normalY: number,
  hatX: number,
  hatY: number,
  mountX: number,
  mountY: number,
): { x: number; y: number } {
  const d = normalizeVector2D(dirX, dirY);
  const n = normalizeVector2D(normalX, normalY);
  const toHero = normalizeVector2D(mountX - hatX, mountY - hatY);

  const fallback = toHero.active
    ? { x: toHero.x, y: toHero.y }
    : n.active
      ? { x: n.x, y: n.y }
      : { x: -1, y: 0 };

  if (!d.active || !n.active) {
    return fallback;
  }

  const dotDN = d.x * n.x + d.y * n.y;
  const reflect = normalizeVector2D(
    d.x - 2 * dotDN * n.x,
    d.y - 2 * dotDN * n.y,
  );
  if (!reflect.active) {
    return fallback;
  }

  if (!toHero.active) {
    return { x: reflect.x, y: reflect.y };
  }

  const dotRH = reflect.x * toHero.x + reflect.y * toHero.y;
  const reflectWeight = dotRH >= 0.25 ? 0.72 : 0.35;
  const heroWeight = 1 - reflectWeight;
  const blended = normalizeVector2D(
    reflect.x * reflectWeight + toHero.x * heroWeight,
    reflect.y * reflectWeight + toHero.y * heroWeight,
  );
  if (!blended.active) {
    return fallback;
  }

  const dotNormal = blended.x * n.x + blended.y * n.y;
  if (dotNormal < 0.05) {
    const pushed = normalizeVector2D(
      blended.x + (0.15 - dotNormal) * n.x,
      blended.y + (0.15 - dotNormal) * n.y,
    );
    if (pushed.active) {
      return { x: pushed.x, y: pushed.y };
    }
  }
  return { x: blended.x, y: blended.y };
}

export function steerHatDeflectedReturnVelocity(
  input: HatReturnSteerInput,
): HatReturnSteerResult {
  const speed = Math.max(1, sanitizeFinite(input.returnSpeed, 390));
  const toHero = normalizeVector2D(
    input.mountX - input.hatX,
    input.mountY - input.hatY,
  );
  let safeTarget: { x: number; y: number };
  if (toHero.active) {
    safeTarget = { x: toHero.x, y: toHero.y };
  } else {
    const fallbackDir = normalizeVector2D(
      input.fallbackDirX ?? 1,
      input.fallbackDirY ?? 0,
    );
    safeTarget = fallbackDir.active
      ? { x: fallbackDir.x, y: fallbackDir.y }
      : { x: 1, y: 0 };
  }

  const dist = Math.hypot(input.mountX - input.hatX, input.mountY - input.hatY);
  if (
    !input.curveActive ||
    dist <= HAT_RETURN_CURVE_LOCK_DIST ||
    input.stateElapsedSec >= HAT_RETURN_CURVE_MAX_SEC ||
    input.flightElapsedSec >= 0.85
  ) {
    return {
      vx: safeTarget.x * speed,
      vy: safeTarget.y * speed,
      curveActive: false,
    };
  }

  const cur = normalizeVector2D(input.currentVx, input.currentVy);
  if (!cur.active) {
    return {
      vx: safeTarget.x * speed,
      vy: safeTarget.y * speed,
      curveActive: false,
    };
  }

  const safeDt = Math.max(0, sanitizeFinite(input.dt, 0));
  const turnRate =
    HAT_RETURN_CURVE_RATE_BASE +
    Math.max(0, input.stateElapsedSec) * HAT_RETURN_CURVE_RATE_ACCEL;
  const maxAngle = turnRate * safeDt;
  const dot = clampValue(cur.x * safeTarget.x + cur.y * safeTarget.y, -1, 1);
  const angle = Math.acos(dot);

  if (!Number.isFinite(angle) || angle <= maxAngle) {
    return {
      vx: safeTarget.x * speed,
      vy: safeTarget.y * speed,
      curveActive: false,
    };
  }

  const cross = cur.x * safeTarget.y - cur.y * safeTarget.x;
  const sign = Math.abs(cross) > 1e-5 ? Math.sign(cross) : 1;
  const theta = sign * maxAngle;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const nextDir = normalizeVector2D(
    cur.x * cos - cur.y * sin,
    cur.x * sin + cur.y * cos,
  );

  if (!nextDir.active) {
    return {
      vx: safeTarget.x * speed,
      vy: safeTarget.y * speed,
      curveActive: false,
    };
  }

  return {
    vx: nextDir.x * speed,
    vy: nextDir.y * speed,
    curveActive: true,
  };
}

export function resolveHatReturnWallSlide(
  x: number,
  y: number,
  vx: number,
  vy: number,
  dt: number,
  radius: number,
  colliders: readonly CollisionRect[],
): { vx: number; vy: number; slid: boolean } {
  if (dt <= 0 || colliders.length === 0) {
    return { vx, vy, slid: false };
  }
  const speed = Math.hypot(vx, vy);
  if (speed <= VECTOR_ZERO_EPSILON) {
    return { vx, vy, slid: false };
  }
  const probeX = x + (vx / speed) * Math.min(HAT_WALL_SWEEP_MAX_STEP_PX, speed * dt);
  const probeY = y + (vy / speed) * Math.min(HAT_WALL_SWEEP_MAX_STEP_PX, speed * dt);

  let nextVx = vx;
  let nextVy = vy;
  let slid = false;

  for (let i = 0; i < colliders.length; i += 1) {
    const rect = colliders[i];
    if (!isValidCollisionRect(rect) || rect.isOneWay) {
      continue;
    }
    const hit = isSlopeRect(rect)
      ? testCircleVsSlope(probeX, probeY, radius, rect)
      : testCircleVsAabb(probeX, probeY, radius, rect);
    if (!hit.hit) {
      continue;
    }
    const inward = nextVx * hit.normalX + nextVy * hit.normalY;
    if (inward < 0) {
      nextVx -= inward * hit.normalX;
      nextVy -= inward * hit.normalY;
      slid = true;
    }
  }

  if (!slid) {
    return { vx, vy, slid: false };
  }
  const reNorm = normalizeVector2D(nextVx, nextVy);
  if (!reNorm.active) {
    return { vx, vy, slid: false };
  }
  return {
    vx: reNorm.x * speed,
    vy: reNorm.y * speed,
    slid: true,
  };
}
