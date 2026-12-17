import {
  COLLISION_SEAM_EPSILON,
  isSlopeRect,
  isValidCollisionRect,
} from './CollisionSolver';
import type { CollisionRect } from './CollisionSolver';

export const AIR_BRAKE_DAMPING = 9.5;
export const AIR_BRAKE_MICRO_DRIFT_EPSILON = 8;

export const WALL_SLIDE_MAX_DOWN_SPEED = 85;
export const WALL_SLIDE_CONTACT_PROBE_PX = 1.25;
export const WALL_SLIDE_MIN_OVERLAP_PX = 4;

export const WALL_BOUNCE_MIN_IMPACT_SPEED = 180;
export const WALL_BOUNCE_MIN_NORMAL_SPEED = 110;
export const WALL_BOUNCE_RESTITUTION = 0.35;
export const WALL_BOUNCE_HIT_STOP_FRAMES = 2;

export type WallContactSide = -1 | 0 | 1;

export interface AirBrakeDampingResult {
  vx: number;
  vy: number;
  zeroedMicroDrift: boolean;
}

export interface WallContactProbeResult {
  side: WallContactSide;
  wallRect: CollisionRect | null;
}

export interface WallBounceEvalInput {
  wasGrounded: boolean;
  groundedNow: boolean;
  hitWallLeft: boolean;
  hitWallRight: boolean;
  preImpactVx: number;
  preImpactVy: number;
  heroX: number;
  heroY: number;
  halfWidth: number;
}

export interface WallBounceEvalResult {
  bounced: boolean;
  vx: number | null;
  bounceDirection: WallContactSide;
  impactSpeed: number;
  normalImpactSpeed: number;
  hitStopFrames: number;
  contactX: number;
  contactY: number;
}

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeZero(value: number): number {
  return Math.abs(value) < 1e-6 || value === 0 ? 0 : value;
}

export function applyAirBrakeDamping(
  vx: number,
  vy: number,
  dt: number,
  dampY = true,
): AirBrakeDampingResult {
  const cleanVx = sanitizeFinite(vx, 0);
  const cleanVy = sanitizeFinite(vy, 0);
  const safeDt = Math.max(0, sanitizeFinite(dt, 0));
  if (safeDt <= 0) {
    return {
      vx: normalizeZero(cleanVx),
      vy: normalizeZero(cleanVy),
      zeroedMicroDrift: false,
    };
  }

  const damp = Math.max(0, 1 - AIR_BRAKE_DAMPING * safeDt);
  let nextVx = cleanVx * damp;
  let nextVy = dampY ? cleanVy * damp : cleanVy;
  let zeroedMicroDrift = false;

  if (dampY) {
    const speed = Math.hypot(nextVx, nextVy);
    if (speed < AIR_BRAKE_MICRO_DRIFT_EPSILON) {
      if (nextVx !== 0 || nextVy !== 0) {
        zeroedMicroDrift = true;
      }
      nextVx = 0;
      nextVy = 0;
    }
  } else if (Math.abs(nextVx) < AIR_BRAKE_MICRO_DRIFT_EPSILON) {
    if (nextVx !== 0) {
      zeroedMicroDrift = true;
    }
    nextVx = 0;
  }

  return {
    vx: normalizeZero(nextVx),
    vy: normalizeZero(nextVy),
    zeroedMicroDrift,
  };
}

export function clampWallSlideDownwardSpeed(
  vy: number,
  maxDownSpeed = WALL_SLIDE_MAX_DOWN_SPEED,
): number {
  const cleanVy = sanitizeFinite(vy, 0);
  const safeMax = Math.max(0, sanitizeFinite(maxDownSpeed, WALL_SLIDE_MAX_DOWN_SPEED));
  if (cleanVy > safeMax) {
    return safeMax;
  }
  return normalizeZero(cleanVy);
}

export function probeAdjacentWallContact(
  x: number,
  y: number,
  halfWidth: number,
  halfHeight: number,
  colliders: readonly CollisionRect[],
  probeDistancePx = WALL_SLIDE_CONTACT_PROBE_PX,
): WallContactProbeResult {
  const cx = sanitizeFinite(x, 0);
  const cy = sanitizeFinite(y, 0);
  const halfW = Math.max(0.5, sanitizeFinite(halfWidth, 6));
  const halfH = Math.max(0.5, sanitizeFinite(halfHeight, 7));
  const safeProbe = Math.max(0.1, sanitizeFinite(probeDistancePx, WALL_SLIDE_CONTACT_PROBE_PX));

  const left = cx - halfW;
  const right = cx + halfW;
  const top = cy - halfH;
  const bottom = cy + halfH;
  const minOverlapY = Math.min(WALL_SLIDE_MIN_OVERLAP_PX, halfH);

  let bestGap = Number.POSITIVE_INFINITY;
  let bestSide: WallContactSide = 0;
  let bestRect: CollisionRect | null = null;

  for (let i = 0; i < colliders.length; i += 1) {
    const rect = colliders[i];
    if (!isValidCollisionRect(rect) || rect.isOneWay || isSlopeRect(rect)) {
      continue;
    }
    const overlapY = Math.min(bottom, rect.y + rect.height) - Math.max(top, rect.y);
    if (overlapY < minOverlapY) {
      continue;
    }

    const rectRight = rect.x + rect.width;
    const gapLeft = left - rectRight;
    if (gapLeft >= -COLLISION_SEAM_EPSILON - 0.5 && gapLeft <= safeProbe) {
      const dist = Math.abs(gapLeft);
      if (dist < bestGap) {
        bestGap = dist;
        bestSide = -1;
        bestRect = rect;
      }
    }

    const gapRight = rect.x - right;
    if (gapRight >= -COLLISION_SEAM_EPSILON - 0.5 && gapRight <= safeProbe) {
      const dist = Math.abs(gapRight);
      if (dist < bestGap) {
        bestGap = dist;
        bestSide = 1;
        bestRect = rect;
      }
    }
  }

  return {
    side: bestSide,
    wallRect: bestRect,
  };
}

export function evaluateElasticWallBounce(
  input: WallBounceEvalInput,
): WallBounceEvalResult {
  const heroX = sanitizeFinite(input.heroX, 0);
  const heroY = sanitizeFinite(input.heroY, 0);
  const halfW = Math.max(0.5, sanitizeFinite(input.halfWidth, 6));

  if (
    input.wasGrounded ||
    input.groundedNow ||
    (!input.hitWallLeft && !input.hitWallRight)
  ) {
    return {
      bounced: false,
      vx: null,
      bounceDirection: 0,
      impactSpeed: 0,
      normalImpactSpeed: 0,
      hitStopFrames: 0,
      contactX: heroX,
      contactY: heroY,
    };
  }

  const preVx = sanitizeFinite(input.preImpactVx, 0);
  const preVy = sanitizeFinite(input.preImpactVy, 0);
  const impactSpeed = Math.hypot(preVx, preVy);
  const normalImpactSpeed = Math.abs(preVx);

  const hitRightMovingRight = input.hitWallRight && preVx > 0;
  const hitLeftMovingLeft = input.hitWallLeft && preVx < 0;
  if (
    (!hitRightMovingRight && !hitLeftMovingLeft) ||
    impactSpeed <= WALL_BOUNCE_MIN_IMPACT_SPEED ||
    normalImpactSpeed < WALL_BOUNCE_MIN_NORMAL_SPEED
  ) {
    return {
      bounced: false,
      vx: null,
      bounceDirection: 0,
      impactSpeed,
      normalImpactSpeed,
      hitStopFrames: 0,
      contactX: heroX,
      contactY: heroY,
    };
  }

  const bounceDirection: WallContactSide = hitLeftMovingLeft ? 1 : -1;
  const bouncedVx = normalizeZero(-preVx * WALL_BOUNCE_RESTITUTION);
  const contactX = hitLeftMovingLeft ? heroX - halfW : heroX + halfW;

  return {
    bounced: true,
    vx: bouncedVx,
    bounceDirection,
    impactSpeed,
    normalImpactSpeed,
    hitStopFrames: WALL_BOUNCE_HIT_STOP_FRAMES,
    contactX,
    contactY: heroY,
  };
}
